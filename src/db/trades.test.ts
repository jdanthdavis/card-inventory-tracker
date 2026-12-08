import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDraft } from '../domain/draft'
import { stockOf } from '../domain/stock'
import { buildTrade, emptyTrade, type TradeState } from '../domain/trade'
import type { SlabItem } from '../domain/types'
import { db } from './db'
import { addItem, deleteItem, DuplicateCertError, ItemSoldError, purchaseContext, updateItem } from './items'
import { recordSale, SaleError, soldStock, voidTransaction } from './sales'
import { loadTradeDraft, recordTrade, saveTradeDraft, type NewTrade } from './trades'

const mine: SlabItem = {
  id: 'mine', type: 'slab', name: 'Mine', set: 'Base Set', cardNumber: '', grader: 'PSA', grade: '9', certNumber: '1',
  quantityAcquired: 1, totalCostCents: 4000, dateAcquired: '2026-12-01', notes: '', createdAt: 1,
}
const theirs = (id: string, certNumber: string): SlabItem => ({ ...mine, id, name: id, certNumber, totalCostCents: 0 })

// The example from the approved design: $100 value out, plus $20 paid.
const trade: NewTrade = {
  id: 't', acquisitionId: 'a', createdAt: 5, date: '2026-12-08', notes: '', paymentMethod: 'Cash',
  valueOutCents: 10000, cashInCents: 0, cashOutCents: 2000, out: [{ itemId: 'mine', quantity: 1 }],
  incoming: [
    { item: theirs('x', '2'), marketValueCents: 9000 },
    { item: theirs('y', '3'), marketValueCents: 6000 },
  ],
}
const get = async (id: string) => (await db.items.get(id))!

beforeEach(async () => {
  await db.delete()
  await db.open()
  await addItem(mine)
})

describe('recordTrade', () => {
  it('books revenue and cost out, and splits the new cost by market value', async () => {
    await saveTradeDraft(emptyTrade())
    await recordTrade(trade)
    const record = (await db.transactions.get('t'))!
    expect(record.linesOut[0]).toMatchObject({ valueCents: 10000, costCents: 4000 })
    expect(record).toMatchObject({ kind: 'trade', cashInCents: 0, cashOutCents: 2000 })
    expect([(await get('x')).totalCostCents, (await get('y')).totalCostCents]).toEqual([7200, 4800])
    expect(stockOf(await get('mine'), await soldStock()).onHand).toBe(0)
    expect(await loadTradeDraft()).toBeUndefined()
  })

  it('lowers the new cost when you receive cash', async () => {
    await recordTrade({ ...trade, cashOutCents: 0, cashInCents: 2500 })
    expect((await get('x')).totalCostCents + (await get('y')).totalCostCents).toBe(7500)
  })

  it('saves nothing if an incoming cert is already in stock', async () => {
    await addItem(theirs('held', '2'))
    await expect(recordTrade(trade)).rejects.toThrow(DuplicateCertError)
    expect(await db.transactions.count()).toBe(0)
    expect(await db.acquisitions.count()).toBe(0)
    expect(await db.items.count()).toBe(2)
  })

  it('refuses more cash than value, or items with no value', async () => {
    await expect(recordTrade({ ...trade, cashOutCents: 0, cashInCents: 10001 })).rejects.toThrow(SaleError)
    const worthless = trade.incoming.map((line) => ({ ...line, marketValueCents: 0 }))
    await expect(recordTrade({ ...trade, incoming: worthless })).rejects.toThrow(SaleError)
  })
})

describe('after a trade', () => {
  beforeEach(() => recordTrade(trade))

  it('locks received items but lets their other details change', async () => {
    const x = await get('x')
    await expect(deleteItem('x')).rejects.toThrow(ItemSoldError)
    await expect(updateItem({ ...x, totalCostCents: 1 })).rejects.toThrow(ItemSoldError)
    await updateItem({ ...x, askingPriceCents: 9500 })
    expect(await purchaseContext(x)).toBeNull()
  })

  it('voiding removes what came in and returns what went out', async () => {
    await voidTransaction('t')
    expect((await db.items.toArray()).map((item) => item.id)).toEqual(['mine'])
    expect(await db.acquisitions.count()).toBe(0)
    expect(stockOf(await get('mine'), await soldStock()).onHand).toBe(1)
    expect((await db.transactions.get('t'))!.linesIn).toHaveLength(2)
  })

  it('cannot be voided after a received item has moved on', async () => {
    await recordSale({
      id: 's', createdAt: 9, date: '2026-12-08', notes: '', paymentMethod: 'Venmo', totalCents: 1,
      lines: [{ itemId: 'x', quantity: 1 }],
    })
    await expect(voidTransaction('t')).rejects.toThrow(SaleError)
    expect(await db.items.count()).toBe(3)
  })
})

describe('buildTrade', () => {
  let id = 0
  const meta = { now: 1, today: '2026-12-08', newId: () => String(++id) }
  const state: TradeState = {
    ...emptyTrade(),
    out: [{ itemId: 'mine', quantity: '1' }],
    incoming: [{ id: 'l', draft: { ...emptyDraft, name: 'Theirs' }, marketValue: '5' }],
  }
  const message = (changes: Partial<TradeState>, value = '10') => {
    const result = buildTrade({ ...state, ...changes }, value, meta)
    return result.ok ? '' : result.message
  }

  it('accepts an even swap with no payment method', () => expect(message({})).toBe(''))

  it('needs both sides, a value, and a method for any cash', () => {
    expect(message({ out: [] })).toMatch(/giving/)
    expect(message({ incoming: [] })).toMatch(/getting/)
    expect(message({}, '')).toMatch(/agreed value/)
    expect(message({ direction: 'pay', cash: '5' })).toMatch(/how the cash/)
    expect(message({ direction: 'receive', cash: '', method: 'Cash' })).toMatch(/cash amount/)
    expect(message({ direction: 'receive', cash: '11', method: 'Cash' })).toMatch(/more cash/)
    expect(message({ entry: { ...emptyDraft, name: 'half' } })).toMatch(/Finish/)
  })

  it('ignores a leftover cash amount once "No cash" is chosen', () => {
    const result = buildTrade({ ...state, cash: '5', method: 'Zelle' }, '10', meta)
    expect(result.ok && [result.cashInCents, result.cashOutCents, result.paymentMethod]).toEqual([0, 0, undefined])
  })
})
