import { allocate } from './split'
import type { Item } from './types'

export interface SaleEntry {
  item: Item
  quantity: number
}

/** The sum of asking prices, or null if any item has none. */
export function askingTotal(entries: SaleEntry[]): number | null {
  let total = 0
  for (const { item, quantity } of entries) {
    if (item.askingPriceCents === undefined) return null
    total += item.askingPriceCents * quantity
  }
  return total
}

/**
 * Shares one sale price across its lines by asking price, or by unit count
 * when any line lacks a usable price.
 */
export function shareRevenue(totalCents: number, entries: SaleEntry[]): number[] {
  const priced = entries.every(({ item }) => item.askingPriceCents)
  return allocate(
    totalCents,
    entries.map(({ item, quantity }) => (priced ? item.askingPriceCents! * quantity : quantity)),
  )
}
