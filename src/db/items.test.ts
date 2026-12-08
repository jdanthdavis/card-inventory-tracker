import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import type { SlabItem } from '../domain/types'
import { db } from './db'
import { addItem, deleteItem, DuplicateCertError, knownSets, loadSettings, recentItems } from './items'

const slab: SlabItem = {
  id: '1', type: 'slab', name: 'Charizard', set: 'Base Set', cardNumber: '4/102', grader: 'PSA', grade: '9',
  certNumber: '555', quantityAcquired: 1, totalCostCents: 10000, dateAcquired: '2026-12-07', notes: '', createdAt: 1,
}

beforeEach(async () => {
  await db.delete()
  await db.open()
})

it('starts with defaults', async () => {
  expect(await loadSettings()).toEqual({ lastType: 'single', lastSet: '' })
})

it('remembers the last type and set', async () => {
  await addItem(slab)
  expect(await loadSettings()).toEqual({ lastType: 'slab', lastSet: 'Base Set' })
  expect(await knownSets()).toEqual(['Base Set'])
})

it('lists newest first', async () => {
  await addItem(slab)
  await addItem({ ...slab, id: '2', certNumber: '556', createdAt: 2 })
  expect((await recentItems()).map((item) => item.id)).toEqual(['2', '1'])
})

it('blocks a duplicate cert from the same grader and changes nothing', async () => {
  await addItem(slab)
  await expect(addItem({ ...slab, id: '2', set: 'Jungle' })).rejects.toThrow(DuplicateCertError)
  expect(await db.items.count()).toBe(1)
  expect((await loadSettings()).lastSet).toBe('Base Set')
  await addItem({ ...slab, id: '3', grader: 'CGC' })
  expect(await db.items.count()).toBe(2)
})

it('can undo an add', async () => {
  await addItem(slab)
  await deleteItem(slab.id)
  expect(await db.items.count()).toBe(0)
})
