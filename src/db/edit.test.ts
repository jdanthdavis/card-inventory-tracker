import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import type { SlabItem } from '../domain/types'
import { db } from './db'
import { deleteItem, DuplicateCertError, loadSettings, purchaseContext, updateItem } from './items'
import { savePurchase } from './purchases'

const a: SlabItem = {
  id: 'a', type: 'slab', name: 'A', set: 'Base Set', cardNumber: '', grader: 'PSA', grade: '9', certNumber: '1',
  quantityAcquired: 1, totalCostCents: 600, dateAcquired: '2026-12-08', notes: '', createdAt: 1, acquisitionId: 'p',
}
const b: SlabItem = { ...a, id: 'b', name: 'B', certNumber: '2', totalCostCents: 400, createdAt: 2 }

beforeEach(async () => {
  await db.delete()
  await db.open()
  await savePurchase({ id: 'p', kind: 'bulk', date: '2026-12-08', totalCostCents: 1000, notes: '', createdAt: 1 }, [a, b])
})

it('updates an item, keeping its own cert, without changing the remembered set', async () => {
  await updateItem({ ...a, name: 'Renamed', set: 'Jungle' })
  expect((await db.items.get('a'))?.name).toBe('Renamed')
  expect((await loadSettings()).lastSet).toBe('Base Set')
})

it("will not take another item's cert", async () => {
  await expect(updateItem({ ...a, certNumber: '2' })).rejects.toThrow(DuplicateCertError)
})

it('will not bring back a deleted item', async () => {
  await deleteItem('a')
  await expect(updateItem(a)).rejects.toThrow()
  expect(await db.items.count()).toBe(1)
})

it('reports how a purchase adds up', async () => {
  expect(await purchaseContext(a)).toEqual({ paidCents: 1000, othersCents: 400 })
})

it('removes the purchase along with its last item', async () => {
  await deleteItem('a')
  expect(await db.acquisitions.count()).toBe(1)
  await deleteItem('b')
  expect(await db.acquisitions.count()).toBe(0)
})
