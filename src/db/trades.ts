import { describeItem } from '../domain/describe'
import { incomingCost, splitIncoming, type Incoming, type TradeState } from '../domain/trade'
import type { Item, PaymentMethod } from '../domain/types'
import { db } from './db'
import { assertNewCert, remember } from './items'
import { SaleError, takeOut, type OutRequest } from './sales'

export interface NewTrade {
  id: string
  acquisitionId: string
  createdAt: number
  date: string
  notes: string
  paymentMethod?: PaymentMethod
  valueOutCents: number
  cashInCents: number
  cashOutCents: number
  out: OutRequest[]
  incoming: Incoming[]
  showId?: string
}

/** Records what left, adds what arrived and clears the draft, all or nothing. */
export async function recordTrade(trade: NewTrade): Promise<void> {
  const { acquisitionId, valueOutCents, out, incoming, ...record } = trade
  await db.transaction('rw', [db.items, db.transactions, db.acquisitions, db.settings, db.drafts], async () => {
    const linesOut = await takeOut(out, valueOutCents)
    const cost = incomingCost(valueOutCents, record.cashInCents, record.cashOutCents)
    if (cost < 0) throw new SaleError('The cash received is more than the value given.')
    const shares = splitIncoming(
      cost,
      incoming.map(({ item, marketValueCents }) => ({ quantity: item.quantityAcquired, marketValueCents })),
    )
    if (!shares) throw new SaleError('Add an incoming item with a market value above 0.')
    const items: Item[] = incoming.map(({ item }, index) => ({ ...item, totalCostCents: shares[index]!, acquisitionId }))

    // Written first, so a slab going out no longer blocks its cert coming back.
    await db.transactions.add({
      ...record,
      kind: 'trade',
      acquisitionId,
      linesOut,
      linesIn: items.map((item, index) => ({
        itemId: item.id,
        name: item.name,
        detail: describeItem(item),
        quantity: item.quantityAcquired,
        costCents: item.totalCostCents,
        marketValueCents: incoming[index]!.marketValueCents,
      })),
    })
    await db.acquisitions.add({
      id: acquisitionId,
      kind: 'trade',
      date: record.date,
      totalCostCents: cost,
      notes: record.notes,
      createdAt: record.createdAt,
    })
    for (const item of items) {
      await assertNewCert(item)
      await db.items.add(item)
    }
    await remember(items.at(-1)!)
    await db.drafts.delete('trade')
  })
}

export async function loadTradeDraft(): Promise<TradeState | undefined> {
  const row = await db.drafts.get('trade')
  return row?.key === 'trade' ? row.value : undefined
}

export async function saveTradeDraft(value: TradeState): Promise<void> {
  await db.drafts.put({ key: 'trade', value })
}
