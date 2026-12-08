import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, expect, it } from 'vitest'
import { emptyBulk } from '../domain/bulk'
import type { Acquisition, SlabItem } from '../domain/types'
import { db } from './db'
import { DuplicateCertError, loadSettings } from './items'
import { deletePurchase, loadBulkDraft, saveBulkDraft, savePurchase } from './purchases'

const purchase: Acquisition = { id: 'p', kind: 'bulk', date: '2026-12-08', totalCostCents: 200, notes: '', createdAt: 1 }
const slab: SlabItem = {
  id: '1', type: 'slab', name: 'Charizard', set: 'Base Set', cardNumber: '4', grader: 'PSA', grade: '9', certNumber: '555',
  quantityAcquired: 1, totalCostCents: 100, dateAcquired: '2026-12-08', notes: '', createdAt: 1, acquisitionId: 'p',
}

beforeEach(async () => {
  await db.delete()
  await db.open()
})

it('saves everything and clears the draft', async () => {
  await saveBulkDraft(emptyBulk())
  await savePurchase(purchase, [slab, { ...slab, id: '2', certNumber: '556', set: 'Jungle' }])
  expect(await db.items.count()).toBe(2)
  expect(await db.acquisitions.count()).toBe(1)
  expect(await loadBulkDraft()).toBeUndefined()
  expect((await loadSettings()).lastSet).toBe('Jungle')
})

it('saves nothing if two lines share a cert, and keeps the draft', async () => {
  await saveBulkDraft(emptyBulk())
  await expect(savePurchase(purchase, [slab, { ...slab, id: '2' }])).rejects.toThrow(DuplicateCertError)
  expect(await db.items.count()).toBe(0)
  expect(await db.acquisitions.count()).toBe(0)
  expect(await loadBulkDraft()).toBeDefined()
})

it('undo removes only that purchase', async () => {
  const other: SlabItem = { ...slab, id: 'other', acquisitionId: undefined, certNumber: '1' }
  await db.items.add(other)
  await savePurchase(purchase, [slab])
  await deletePurchase('p')
  expect((await db.items.toArray()).map((item) => item.id)).toEqual(['other'])
  expect(await db.acquisitions.count()).toBe(0)
})

it('keeps feature 1 data when upgrading the database', async () => {
  db.close()
  await Dexie.delete('card-inventory')
  const old = new Dexie('card-inventory')
  old.version(1).stores({ items: 'id, type, set, certNumber, createdAt', settings: 'key' })
  await old.table('items').add(slab)
  old.close()
  await db.open()
  expect(await db.items.count()).toBe(1)
  expect(await db.drafts.count()).toBe(0)
})
