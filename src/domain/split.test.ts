import { describe, expect, it } from 'vitest'
import { buildPurchase, emptyBulk, type BulkState } from './bulk'
import { emptyDraft } from './draft'
import { allocate, splitCost } from './split'

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

describe('allocate', () => {
  it('hands out leftover cents without losing any', () => {
    expect(allocate(1000, [1, 1, 1])).toEqual([334, 333, 333])
    expect(allocate(1, [1, 5])).toEqual([0, 1])
    expect(allocate(0, [3, 7])).toEqual([0, 0])
  })

  it('always adds up to the total', () => {
    for (let total = 0; total < 500; total += 7) {
      expect(sum(allocate(total, [199, 4500, 1, 33, 33]))).toBe(total)
    }
    expect(sum(allocate(99_999_999_99, [12_345_678_9, 98_765_432_1, 7]))).toBe(99_999_999_99)
  })
})

describe('splitCost', () => {
  const lines = [
    { quantity: 1, askingPriceCents: 9000 },
    { quantity: 3, askingPriceCents: 1000 },
  ]

  it('weights by asking price × quantity', () => {
    expect(splitCost(6000, lines, 'asking')).toEqual({ ok: true, shares: [4500, 1500] })
  })

  it('splits evenly per unit', () => {
    expect(splitCost(6000, lines, 'even')).toEqual({ ok: true, shares: [1500, 4500] })
  })

  it('keeps fixed costs and splits the rest', () => {
    const result = splitCost(6000, [{ ...lines[0]!, fixedCents: 5000 }, lines[1]!, { quantity: 1, askingPriceCents: 1000 }], 'asking')
    expect(result).toEqual({ ok: true, shares: [5000, 750, 250] })
  })

  it('needs an asking price only on lines it has to calculate', () => {
    expect(splitCost(100, [{ quantity: 1 }], 'asking').ok).toBe(false)
    expect(splitCost(100, [{ quantity: 1 }], 'even').ok).toBe(true)
    expect(splitCost(100, [{ quantity: 1, fixedCents: 40 }, lines[0]!], 'asking').ok).toBe(true)
  })

  it('rejects fixed costs that do not fit the total', () => {
    expect(splitCost(100, [{ quantity: 1, fixedCents: 101 }], 'even').ok).toBe(false)
    expect(splitCost(100, [{ quantity: 1, fixedCents: 99 }], 'even').ok).toBe(false)
    expect(splitCost(100, [], 'even').ok).toBe(false)
  })
})

describe('buildPurchase', () => {
  let id = 0
  const meta = { now: 100, today: '2026-12-08', newId: () => String(++id) }
  const line = (name: string, askingPrice: string) => ({ id: name, fixedCost: '', draft: { ...emptyDraft, name, askingPrice } })
  const state: BulkState = { ...emptyBulk(), total: '10', lines: [line('a', '5'), line('b', '5'), line('c', '5')] }

  it('links the items to the purchase and gives them its date', () => {
    const result = buildPurchase({ ...state, date: '2026-11-30' }, meta)
    if (!result.ok) throw new Error(result.message)
    expect(result.items.map((item) => item.totalCostCents)).toEqual([334, 333, 333])
    for (const item of result.items) {
      expect(item).toMatchObject({ acquisitionId: result.acquisition.id, dateAcquired: '2026-11-30' })
    }
  })

  it('will not save while an item is still being typed', () => {
    expect(buildPurchase({ ...state, entry: { ...emptyDraft, name: 'd' } }, meta).ok).toBe(false)
    expect(buildPurchase({ ...state, editingId: 'a' }, meta).ok).toBe(false)
  })

  it('needs a total', () => {
    expect(buildPurchase({ ...state, total: '' }, meta).ok).toBe(false)
  })
})
