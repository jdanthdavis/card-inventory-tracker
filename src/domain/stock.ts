import type { Item, Transaction } from './types'

/** Units and cost that have left each item, ignoring voided records. */
export type Sold = Map<string, { quantity: number; costCents: number }>

export function stockMap(transactions: Transaction[]): Sold {
  const sold: Sold = new Map()
  for (const transaction of transactions) {
    if (transaction.voidedAt !== undefined) continue
    for (const line of transaction.linesOut) {
      const total = sold.get(line.itemId) ?? { quantity: 0, costCents: 0 }
      sold.set(line.itemId, {
        quantity: total.quantity + line.quantity,
        costCents: total.costCents + line.costCents,
      })
    }
  }
  return sold
}

export interface Stock {
  onHand: number
  /** Cost still held by the units on hand. */
  costCents: number
}

export function stockOf(item: Item, sold: Sold): Stock {
  const out = sold.get(item.id)
  return {
    onHand: item.quantityAcquired - (out?.quantity ?? 0),
    costCents: item.totalCostCents - (out?.costCents ?? 0),
  }
}

/** Cost of some of the units on hand. Selling the last one takes every cent left. */
export function costOfUnits(stock: Stock, quantity: number): number {
  return quantity === stock.onHand ? stock.costCents : Math.round((stock.costCents * quantity) / stock.onHand)
}
