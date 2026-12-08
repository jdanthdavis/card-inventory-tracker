import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { exportCsv, importCsv } from '../domain/backup'
import { stockMap, stockOf } from '../domain/stock'
import type { SlabItem, Transaction } from '../domain/types'
import { readEverything, replaceEverything } from './backup'
import { db } from './db'
import { addItem, deleteItem, DuplicateCertError, updateItem } from './items'
import { deletePurchase, savePurchase } from './purchases'
import { recordSale, voidTransaction } from './sales'
import { addExpense, addShow, removeExpense, removeShow } from './shows'
import { recordTrade } from './trades'

const slab = (id: string, certNumber = id): SlabItem => ({
  id, type: 'slab', name: id, set: 'Base Set', cardNumber: '', grader: 'PSA', grade: '9', certNumber,
  quantityAcquired: 1, totalCostCents: 100, dateAcquired: '2026-12-08', notes: '', createdAt: 1,
})
const item = async (id: string) => (await db.items.get(id))!
const deleted = async () => (await db.tombstones.toArray()).map((t) => t.key).sort()
const sale = (id: string, itemId: string) => ({
  id, createdAt: 1, date: '2026-12-08', notes: '', paymentMethod: 'Cash' as const, totalCents: 500,
  lines: [{ itemId, quantity: 1 }],
})
let clock = 0
const at = (time: number) => (clock = time)

beforeEach(async () => {
  await db.delete()
  await db.open()
  at(1000)
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
})
afterEach(() => vi.restoreAllMocks())

describe('change tracking', () => {
  it('dates a new record', async () => {
    await addItem(slab('a'))
    expect((await item('a')).writtenAt).toBe(1000)
    expect((await item('a')).editedAt).toBeUndefined()
  })

  it('dates only the fields that changed, and keeps earlier dates', async () => {
    await addItem(slab('a'))
    const original = slab('a')
    at(2000)
    await updateItem({ ...original, notes: 'mint', askingPriceCents: undefined })
    at(3000)
    await updateItem({ ...original, notes: 'mint', askingPriceCents: 900 })
    expect(await item('a')).toMatchObject({ writtenAt: 1000, editedAt: { notes: 2000, askingPriceCents: 3000 } })
    expect(Object.keys((await item('a')).editedAt!)).toHaveLength(2)
  })

  it('dates nothing when a save changes nothing', async () => {
    await addItem(slab('a'))
    at(2000)
    await updateItem(slab('a'))
    expect((await item('a')).editedAt).toBeUndefined()
  })

  it('dates voiding a sale and removing a show', async () => {
    await addItem(slab('a'))
    await recordSale(sale('s', 'a'))
    at(2000)
    await addShow({ id: 'w', name: 'W', date: '2026-12-08', endDate: '2026-12-08', createdAt: 1 })
    at(3000)
    await voidTransaction('s', 3000)
    at(4000)
    await removeShow('w')
    expect((await db.transactions.get('s'))!.editedAt).toEqual({ voidedAt: 3000, showId: 4000 })
  })
})

describe('deletions are remembered', () => {
  it('for items, expenses and shows', async () => {
    await addItem(slab('a'))
    await addExpense({ id: 'e', date: '2026-12-08', category: 'other', amountCents: 1, description: '', createdAt: 1 })
    await addShow({ id: 'w', name: 'W', date: '2027-01-01', endDate: '2027-01-01', createdAt: 1 })
    await deleteItem('a')
    await removeExpense('e')
    await removeShow('w')
    await removeExpense('never-existed')
    expect(await deleted()).toEqual(['expenses:e', 'items:a', 'shows:w'])
  })

  it('for an undone purchase and a voided trade', async () => {
    await savePurchase(
      { id: 'p', kind: 'bulk', date: '2026-12-08', totalCostCents: 100, notes: '', createdAt: 1 },
      [{ ...slab('b'), acquisitionId: 'p' }],
    )
    await deletePurchase('p')
    await addItem(slab('mine'))
    await recordTrade({
      id: 't', acquisitionId: 'ta', createdAt: 1, date: '2026-12-08', notes: '', valueOutCents: 100,
      cashInCents: 0, cashOutCents: 0, out: [{ itemId: 'mine', quantity: 1 }],
      incoming: [{ item: slab('got'), marketValueCents: 1 }],
    })
    await voidTransaction('t')
    expect(await deleted()).toEqual(['acquisitions:p', 'acquisitions:ta', 'items:b', 'items:got'])
  })

  it('and an import deletes what the file lacks while reviving what it has', async () => {
    await addItem(slab('kept'))
    const backup = exportCsv(await readEverything(), 0)
    await deleteItem('kept')
    await addItem(slab('newer'))
    at(5000)
    await replaceEverything(importCsv(backup))
    expect(await deleted()).toEqual(['items:newer'])
    expect((await item('kept')).writtenAt).toBe(5000)
  })
})

describe('conflicts that syncing can create', () => {
  const record = (id: string): Transaction => ({
    id, kind: 'sale', date: '2026-12-08', notes: '', paymentMethod: 'Cash', cashInCents: 500, cashOutCents: 0,
    createdAt: 1, linesOut: [{ itemId: 'a', name: 'a', detail: '', quantity: 1, valueCents: 500, costCents: 100 }],
  })

  it('flags an oversold item, blocks selling it, and clears when one sale is voided', async () => {
    await addItem(slab('a'))
    await db.transactions.bulkAdd([record('phone'), record('laptop')])
    const stock = async () => stockOf(await item('a'), stockMap(await db.transactions.toArray()))
    expect(await stock()).toEqual({ onHand: 0, oversold: 1, costCents: 0 })
    await expect(recordSale(sale('third', 'a'))).rejects.toThrow()
    await voidTransaction('laptop')
    expect(await stock()).toEqual({ onHand: 0, oversold: 0, costCents: 0 })
  })

  it('leaves duplicate certs editable but still blocks making a new one', async () => {
    await db.items.bulkAdd([slab('a', '7'), slab('b', '7')])
    await updateItem({ ...slab('a', '7'), notes: 'checking' })
    await addItem(slab('c', '8'))
    await expect(updateItem(slab('c', '7'))).rejects.toThrow(DuplicateCertError)
  })
})

it('upgrades existing data, dating it from when it was created', async () => {
  db.close()
  await Dexie.delete('card-inventory')
  const old = new Dexie('card-inventory')
  old.version(4).stores({
    items: 'id, type, set, certNumber, createdAt, acquisitionId', settings: 'key', acquisitions: 'id, createdAt',
    drafts: 'key', transactions: 'id, createdAt', shows: 'id, date', expenses: 'id, date, showId',
  })
  await old.table('items').add({ ...slab('a'), createdAt: 111 })
  await old.table('transactions').add({ id: 's', createdAt: 222, voidedAt: 333, linesOut: [] })
  old.close()
  at(9999)
  await db.open()
  expect(await item('a')).toMatchObject({ writtenAt: 111 })
  expect((await item('a')).editedAt).toBeUndefined()
  expect(await db.transactions.get('s')).toMatchObject({ writtenAt: 222, editedAt: { voidedAt: 333 } })
})
