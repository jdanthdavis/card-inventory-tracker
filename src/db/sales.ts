import { describeItem } from '../domain/describe'
import { shareRevenue } from '../domain/sale'
import { costOfUnits, stockMap, stockOf, type Sold } from '../domain/stock'
import type { Item, LineOut, PaymentMethod, Transaction } from '../domain/types'
import { db } from './db'
import { remove } from './remove'
import { anySold, assertNewCert } from './items'

export class SaleError extends Error {}

export interface OutRequest {
  itemId: string
  quantity: number
}

export interface NewSale {
  id: string
  createdAt: number
  date: string
  notes: string
  paymentMethod: PaymentMethod
  totalCents: number
  lines: OutRequest[]
  showId?: string
}

/**
 * Checks stock and builds the outgoing lines, sharing the value across them.
 * Call inside a transaction that includes items and transactions.
 */
export async function takeOut(lines: OutRequest[], valueCents: number): Promise<LineOut[]> {
  if (lines.length === 0) throw new SaleError('Add at least one item going out.')
  if (new Set(lines.map((line) => line.itemId)).size !== lines.length) {
    throw new SaleError('The same item is listed twice.')
  }
  const sold = await soldStock()
  const entries: { item: Item; quantity: number }[] = []
  for (const { itemId, quantity } of lines) {
    const item = await db.items.get(itemId)
    if (!item) throw new SaleError('One of the items no longer exists.')
    const { onHand } = stockOf(item, sold)
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > onHand) {
      throw new SaleError(`${item.name}: enter a quantity from 1 to ${onHand}.`)
    }
    entries.push({ item, quantity })
  }
  const revenue = shareRevenue(valueCents, entries)
  return entries.map(({ item, quantity }, index) => ({
    itemId: item.id,
    name: item.name,
    detail: describeItem(item),
    quantity,
    valueCents: revenue[index]!,
    costCents: costOfUnits(stockOf(item, sold), quantity),
  }))
}

/** Checks stock and records the sale in one step, so nothing is sold twice. */
export async function recordSale(sale: NewSale): Promise<void> {
  await db.transaction('rw', db.items, db.transactions, async () => {
    const { lines, totalCents, ...record } = sale
    const linesOut = await takeOut(lines, totalCents)
    await db.transactions.add({ ...record, kind: 'sale', cashInCents: totalCents, cashOutCents: 0, linesOut })
  })
}

/**
 * Undoes a sale or trade. Outgoing items return to stock and incoming ones are
 * removed. The record is kept, marked as voided.
 */
export async function voidTransaction(id: string, now = Date.now()): Promise<void> {
  await db.transaction('rw', db.items, db.transactions, db.acquisitions, db.tombstones, async () => {
    const record = await db.transactions.get(id)
    if (!record || record.voidedAt !== undefined) return
    const received = (record.linesIn ?? []).map((line) => line.itemId)
    if (await anySold(received)) {
      throw new SaleError('Something you received has since been sold or traded. Void that first.')
    }
    await remove('items', received)
    if (record.acquisitionId) await remove('acquisitions', [record.acquisitionId])
    await db.transactions.update(id, { voidedAt: now })
    // A slab bought back since would now be in stock twice; this aborts the void.
    for (const line of record.linesOut) {
      const item = await db.items.get(line.itemId)
      if (item) await assertNewCert(item)
    }
  })
}

export async function soldStock(): Promise<Sold> {
  return stockMap(await db.transactions.toArray())
}

export function recentTransactions(kind: Transaction['kind'], limit: number): Promise<Transaction[]> {
  return db.transactions
    .orderBy('createdAt')
    .reverse()
    .filter((record) => record.kind === kind)
    .limit(limit)
    .toArray()
}
