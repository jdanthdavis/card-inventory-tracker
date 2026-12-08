import type { Condition, Item, ItemType } from './types'

export type SortOrder = 'newest' | 'name' | 'price-high' | 'price-low'

export interface Filters {
  query: string
  type: ItemType | 'all'
  /** Empty means any. */
  set: string
  /** Only applies when type is "single". */
  condition: Condition | ''
  /** Only applies when type is "slab". */
  grader: string
  sort: SortOrder
}

export const noFilters: Filters = { query: '', type: 'all', set: '', condition: '', grader: '', sort: 'newest' }

/** Lowercase without accents, so "pokemon" finds "Pokémon". */
const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

function searchText(item: Item): string {
  const parts = [item.name, item.set, item.notes]
  if (item.type === 'single') parts.push(item.cardNumber, item.variant)
  if (item.type === 'slab') parts.push(item.cardNumber, item.grader, item.grade, item.certNumber)
  return normalize(parts.join(' '))
}

function compare(sort: SortOrder): (a: Item, b: Item) => number {
  const newest = (a: Item, b: Item) => b.createdAt - a.createdAt
  if (sort === 'newest') return newest
  if (sort === 'name') return (a, b) => a.name.localeCompare(b.name) || newest(a, b)
  const direction = sort === 'price-high' ? -1 : 1
  return (a, b) => {
    const x = a.askingPriceCents
    const y = b.askingPriceCents
    // Unpriced items go last in both directions.
    if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined) || newest(a, b)
    return (x - y) * direction || newest(a, b)
  }
}

/** Every word typed must appear somewhere in the item. */
export function searchItems(items: Item[], filters: Filters): Item[] {
  const words = normalize(filters.query).split(/\s+/).filter(Boolean)
  return items
    .filter((item) => {
      if (filters.type !== 'all' && item.type !== filters.type) return false
      if (filters.set && item.set !== filters.set) return false
      if (filters.type === 'single' && filters.condition) {
        if (item.type !== 'single' || item.condition !== filters.condition) return false
      }
      if (filters.type === 'slab' && filters.grader) {
        if (item.type !== 'slab' || item.grader !== filters.grader) return false
      }
      const text = searchText(item)
      return words.every((word) => text.includes(word))
    })
    .sort(compare(filters.sort))
}
