import { describe, expect, it } from 'vitest'
import { draftToItem, emptyDraft, itemToDraft, type ItemDraft } from './draft'
import { noFilters, searchItems, type Filters } from './search'
import type { Item } from './types'

function make(id: string, changes: Partial<ItemDraft>): Item {
  const result = draftToItem(
    { ...emptyDraft, unitCost: '1', ...changes },
    { id, createdAt: Number(id), today: '2026-12-08' },
  )
  if (!result.ok) throw new Error(JSON.stringify(result.errors))
  return result.item
}

const items = [
  make('1', { name: 'Charizard', set: 'Base Set', cardNumber: '4/102', condition: 'LP', askingPrice: '300' }),
  make('2', { type: 'slab', name: 'Charizard', set: 'Evolutions', grader: 'PSA', grade: '10', certNumber: '9876', askingPrice: '90' }),
  make('3', { type: 'sealed', name: 'Pokémon 151 Booster Bundle', set: '151' }),
]
const ids = (changes: Partial<Filters>) => searchItems(items, { ...noFilters, ...changes }).map((item) => item.id)

describe('searchItems', () => {
  it('returns everything, newest first, with no filters', () => expect(ids({})).toEqual(['3', '2', '1']))

  it('needs every word, in any field and order', () => {
    expect(ids({ query: 'base CHAR' })).toEqual(['1'])
    expect(ids({ query: 'psa 10' })).toEqual(['2'])
    expect(ids({ query: '4/102' })).toEqual(['1'])
    expect(ids({ query: '9876' })).toEqual(['2'])
    expect(ids({ query: 'charizard jungle' })).toEqual([])
  })

  it('ignores accents', () => expect(ids({ query: 'pokemon' })).toEqual(['3']))

  it('filters by type, set, condition and grader', () => {
    expect(ids({ type: 'slab' })).toEqual(['2'])
    expect(ids({ set: 'Base Set' })).toEqual(['1'])
    expect(ids({ type: 'single', condition: 'NM' })).toEqual([])
    expect(ids({ type: 'slab', grader: 'PSA' })).toEqual(['2'])
    // Left over from another type, so ignored.
    expect(ids({ type: 'all', condition: 'NM' })).toHaveLength(3)
  })

  it('puts unpriced items last in both price orders', () => {
    expect(ids({ sort: 'price-high' })).toEqual(['1', '2', '3'])
    expect(ids({ sort: 'price-low' })).toEqual(['2', '1', '3'])
  })
})

it('an item survives a round trip through the edit form unchanged', () => {
  for (const item of items) {
    const result = draftToItem(itemToDraft(item), {
      id: item.id, createdAt: item.createdAt, today: 'unused', totalCostCents: item.totalCostCents,
    })
    expect(result.ok && result.item).toEqual(item)
  }
})
