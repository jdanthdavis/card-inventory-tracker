import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { resolveShow, summarize } from '../domain/summary'
import type { Expense, Show, Transaction } from '../domain/types'
import { db } from './db'
import { addExpense, addShow, allShows, ledger, removeShow } from './shows'

const show: Show = { id: 'w', name: 'Winter', date: '2026-12-05', endDate: '2026-12-06', createdAt: 1 }
const line = (valueCents: number, costCents: number) => ({ itemId: 'i', name: 'n', detail: '', quantity: 1, valueCents, costCents })
const record = (id: string, changes: Partial<Transaction>): Transaction => ({
  id, kind: 'sale', date: '2026-12-05', notes: '', paymentMethod: 'Cash', cashInCents: 10000, cashOutCents: 0,
  linesOut: [line(10000, 4000)], createdAt: 1, ...changes,
})
const expense = (id: string, changes: Partial<Expense>): Expense => ({
  id, date: '2026-12-05', category: 'other', amountCents: 500, description: '', createdAt: 1, ...changes,
})
const fee = expense('fee', { category: 'table_fee', amountCents: 6000 })

beforeEach(async () => {
  await db.delete()
  await db.open()
  await db.transactions.bulkAdd([
    record('sale', {}),
    record('trade', {
      kind: 'trade', date: '2026-12-06', paymentMethod: 'Venmo', cashInCents: 0, cashOutCents: 2000,
      linesOut: [line(5000, 1000)],
    }),
    record('voided', { voidedAt: 5 }),
    record('later', { date: '2026-12-07' }),
  ])
})

describe('summarize', () => {
  it('works out profit for a show, ignoring voided and outside records', async () => {
    await addExpense(expense('parking', {}))
    expect(await addShow(show, fee)).toBe(4) // sale, trade, voided and parking
    const { transactions, expenses } = await ledger()
    expect(summarize(transactions, expenses, { kind: 'show', showId: 'w' })).toMatchObject({
      salesRevenueCents: 10000,
      tradeRevenueCents: 5000,
      revenueCents: 15000,
      costOfGoodsCents: 5000,
      grossProfitCents: 10000,
      tableFeeCents: 6000,
      otherExpenseCents: 500,
      netProfitCents: 3500,
      received: { Cash: 10000, Venmo: 0 },
      paid: { Cash: 0, Venmo: 2000 },
    })
  })

  it('filters by dates, inclusive and open-ended, and can go negative', async () => {
    const { transactions } = await ledger()
    const revenue = (from: string, to: string) => summarize(transactions, [], { kind: 'dates', from, to }).revenueCents
    expect(revenue('2026-12-06', '2026-12-06')).toBe(5000)
    expect(revenue('2026-12-06', '')).toBe(15000)
    expect(revenue('', '')).toBe(25000)
    expect(summarize([], [fee], { kind: 'all' }).netProfitCents).toBe(-6000)
  })
})

describe('shows', () => {
  it('does not take records that already belong to another show', async () => {
    await addShow(show)
    expect(await addShow({ ...show, id: 'other' })).toBe(0)
  })

  it('keeps records when a show is removed', async () => {
    await addShow(show, fee)
    await removeShow('w')
    expect(await allShows()).toEqual([])
    const { transactions, expenses } = await ledger()
    expect(transactions).toHaveLength(4)
    expect(expenses).toHaveLength(1)
    expect([...transactions, ...expenses].some((r) => 'showId' in r)).toBe(false)
  })

  it('picks the show covering a date unless told otherwise', () => {
    expect(resolveShow(null, '2026-12-06', [show])).toBe('w')
    expect(resolveShow(null, '2026-12-07', [show])).toBe('')
    expect(resolveShow('', '2026-12-05', [show])).toBe('')
    expect(resolveShow('w', '2026-12-30', [show])).toBe('w')
    expect(resolveShow('removed', '2026-12-05', [show])).toBe('w')
  })
})
