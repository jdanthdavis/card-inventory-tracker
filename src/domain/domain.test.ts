import { describe, expect, it } from 'vitest'
import { today } from './date'
import { draftToItem, emptyDraft, nextDraft, type ItemDraft } from './draft'
import { parseMoney } from './money'

const meta = { id: 'a', createdAt: 1, today: '2026-12-07' }
const valid: ItemDraft = { ...emptyDraft, name: 'Pikachu', set: 'Base Set', unitCost: '3.33', quantity: '3' }

describe('parseMoney', () => {
  it.each([['12', 1200], ['12.5', 1250], ['$1,234.56', 123456], ['.5', 50], ['0', 0], ['19.99', 1999]])(
    'reads %s',
    (input, cents) => expect(parseMoney(input)).toBe(cents),
  )

  it.each(['', '.', '$', '-1', '12,50', '1.234', 'abc', '1e3'])('rejects "%s"', (input) =>
    expect(parseMoney(input)).toBeNull(),
  )
})

describe('draftToItem', () => {
  it('stores the lot total and defaults the date to today', () => {
    const result = draftToItem(valid, meta)
    expect(result.ok && result.item).toMatchObject({ totalCostCents: 999, quantityAcquired: 3, dateAcquired: '2026-12-07' })
  })

  it('requires a cost but accepts zero', () => {
    expect(draftToItem({ ...valid, unitCost: '' }, meta).ok).toBe(false)
    expect(draftToItem({ ...valid, unitCost: '0' }, meta).ok).toBe(true)
  })

  it.each(['0', '1.5', '', '-2'])('rejects quantity "%s"', (quantity) =>
    expect(draftToItem({ ...valid, quantity }, meta).ok).toBe(false),
  )

  it('limits a certified slab to one', () => {
    const slab: ItemDraft = { ...valid, type: 'slab', grade: '10', certNumber: '123' }
    expect(draftToItem(slab, meta).ok).toBe(false)
    expect(draftToItem({ ...slab, quantity: '1' }, meta).ok).toBe(true)
  })

  it('keeps only the fields that belong to the type', () => {
    const result = draftToItem({ ...valid, type: 'sealed', cardNumber: '4', certNumber: '9' }, meta)
    expect(result.ok && result.item).not.toHaveProperty('cardNumber')
    expect(result.ok && result.item).not.toHaveProperty('certNumber')
  })
})

it('nextDraft keeps set and type and clears the card', () => {
  expect(nextDraft({ ...valid, type: 'slab' })).toMatchObject({ type: 'slab', set: 'Base Set', name: '', unitCost: '', quantity: '1' })
})

it('today uses local time', () => {
  expect(today(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
})
