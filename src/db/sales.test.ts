import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import type { SealedItem, SlabItem } from '../domain/types'
import { stockOf } from '../domain/stock'
import { db } from './db'
import { addItem, deleteItem, DuplicateCertError, ItemSoldError, updateItem } from './items'
import { deletePurchase, savePurchase } from './purchases'
import { recordSale, SaleError, soldStock, voidTransaction, type NewSale } from './sales'

const base = { set: '151', dateAcquired: '2026-12-08', notes: '', createdAt: 1 }
const box: SealedItem = { ...base, id: 'box', type: 'sealed', name: 'Box', quantityAcquired: 3, totalCostCents: 1000, askingPriceCents: 900 }
const slab: SlabItem = {
  ...base, id: 'slab', type: 'slab', name: 'Mew', cardNumber: '151', grader: 'PSA', grade: '10', certNumber: '7',
  quantityAcquired: 1, totalCostCents: 5000, askingPriceCents: 8100,
}

let next = 0
const sale = (lines: NewSale['lines'], totalCents = 1000): NewSale => ({
  id: `s${++next}`, createdAt: next, date: '2026-12-08', notes: '', paymentMethod: 'Cash', totalCents, lines,
})
const sell = (itemId: string, quantity = 1) => {
  const entry = sale([{ itemId, quantity }])
  return recordSale(entry).then(() => entry.id)
}
const stock = async (id: string) => stockOf((await db.items.get(id))!, await soldStock())
const costs = async () => (await db.transactions.orderBy('createdAt').toArray()).map((t) => t.linesOut[0]!.costCents)

beforeEach(async () => {
  await db.delete()
  await db.open()
  await addItem(box)
  await addItem(slab)
})

describe('recordSale', () => {
  it('shares the price by asking price and freezes cost', async () => {
    await recordSale(sale([{ itemId: 'box', quantity: 1 }, { itemId: 'slab', quantity: 1 }], 8000))
    const [record] = await db.transactions.toArray()
    expect(record!.linesOut.map((line) => [line.valueCents, line.costCents])).toEqual([[800, 333], [7200, 5000]])
    expect(record!.cashInCents).toBe(8000)
    expect(await stock('box')).toEqual({ onHand: 2, oversold: 0, costCents: 667 })
  })

  it('accounts for every cent of cost across partial sales and voids', async () => {
    const first = await sell('box')
    await sell('box')
    await voidTransaction(first)
    await sell('box')
    await sell('box')
    expect(await stock('box')).toEqual({ onHand: 0, oversold: 0, costCents: 0 })
    const live = (await db.transactions.toArray()).filter((t) => t.voidedAt === undefined)
    expect(live.reduce((sum, t) => sum + t.linesOut[0]!.costCents, 0)).toBe(1000)
    expect(await costs()).toHaveLength(4)
  })

  it.each([0, 4, 1.5])('rejects quantity %s and records nothing', async (quantity) => {
    await expect(sell('box', quantity)).rejects.toThrow(SaleError)
    expect(await db.transactions.count()).toBe(0)
  })

  it('will not sell what is already gone, or the same item twice in one sale', async () => {
    await sell('slab')
    await expect(sell('slab')).rejects.toThrow(SaleError)
    const twice = [{ itemId: 'box', quantity: 2 }, { itemId: 'box', quantity: 2 }]
    await expect(recordSale(sale(twice))).rejects.toThrow(SaleError)
  })
})

describe('after a sale', () => {
  it('locks stock fields but not the rest', async () => {
    await sell('box')
    await expect(updateItem({ ...box, quantityAcquired: 5 })).rejects.toThrow(ItemSoldError)
    await expect(updateItem({ ...box, totalCostCents: 1 })).rejects.toThrow(ItemSoldError)
    await updateItem({ ...box, askingPriceCents: 950 })
  })

  it('refuses deleting until the sale is voided, and keeps the history', async () => {
    const id = await sell('box')
    await expect(deleteItem('box')).rejects.toThrow(ItemSoldError)
    await voidTransaction(id)
    await deleteItem('box')
    expect((await db.transactions.get(id))!.linesOut[0]!.name).toBe('Box')
  })

  it('refuses undoing a purchase', async () => {
    await savePurchase(
      { id: 'p', kind: 'bulk', date: '2026-12-08', totalCostCents: 1, notes: '', createdAt: 1 },
      [{ ...box, id: 'bought', acquisitionId: 'p' }],
    )
    await sell('bought')
    await expect(deletePurchase('p')).rejects.toThrow(ItemSoldError)
    expect(await db.items.get('bought')).toBeDefined()
  })

  it('lets a sold slab be bought back, then will not void into a duplicate', async () => {
    const id = await sell('slab')
    await addItem({ ...slab, id: 'again' })
    await expect(voidTransaction(id)).rejects.toThrow(DuplicateCertError)
    expect((await db.transactions.get(id))!.voidedAt).toBeUndefined()
    // The old sold-out record can still have its notes edited.
    await updateItem({ ...slab, notes: 'sold to a regular' })
  })
})
