import { stockMap, stockOf } from '../domain/stock'
import type { Item, ItemType } from '../domain/types'
import { db, type Settings } from './db'
import { remove } from './remove'

export class DuplicateCertError extends Error {}
export class ItemSoldError extends Error {}

/** True if any sale or trade that still counts includes one of these items. */
export async function anySold(ids: string[]): Promise<boolean> {
  const sold = stockMap(await db.transactions.toArray())
  return ids.some((id) => sold.has(id))
}

/**
 * Why an item's type, quantity and cost can't change, or '' if they can.
 * Call inside a transaction that includes transactions and acquisitions.
 */
export async function lockReason(item: Item): Promise<string> {
  if (await anySold([item.id])) return 'Some have been sold or traded. Void that sale or trade first.'
  // A trade's incoming costs must keep adding up to what was given for them.
  const source = item.acquisitionId ? await db.acquisitions.get(item.acquisitionId) : undefined
  return source?.kind === 'trade' ? 'This came from a trade. Void the trade to change or remove it.' : ''
}

/** Saves the item and remembers its type and set, all or nothing. */
export async function addItem(item: Item): Promise<void> {
  await db.transaction('rw', db.items, db.settings, db.transactions, async () => {
    await assertNewCert(item)
    await db.items.add(item)
    await remember(item)
  })
}

/**
 * Refuses a second in-stock slab with the same grader and cert. A sold slab can
 * be bought back. Call inside a transaction that includes items and transactions.
 */
export async function assertNewCert(item: Item): Promise<void> {
  if (item.type !== 'slab' || !item.certNumber) return
  const sold = stockMap(await db.transactions.toArray())
  if (stockOf(item, sold).onHand === 0) return
  const clash = await db.items
    .where('certNumber')
    .equals(item.certNumber)
    .filter(
      (other) =>
        other.id !== item.id && other.type === 'slab' && other.grader === item.grader && stockOf(other, sold).onHand > 0,
    )
    .first()
  if (clash) throw new DuplicateCertError(`${item.grader} cert ${item.certNumber} is already in inventory`)
}

export async function remember(item: Item): Promise<void> {
  await db.settings.bulkPut([
    { key: 'lastType', value: item.type },
    { key: 'lastSet', value: item.set },
  ])
}

const certKey = (item: Item) => (item.type === 'slab' ? `${item.grader}\n${item.certNumber}` : '')

export async function updateItem(item: Item): Promise<void> {
  await db.transaction('rw', db.items, db.transactions, db.acquisitions, async () => {
    // put() alone would bring back an item that had since been deleted.
    const before = await db.items.get(item.id)
    if (!before) throw new Error('Item no longer exists')
    const stockChanged =
      before.type !== item.type ||
      before.quantityAcquired !== item.quantityAcquired ||
      before.totalCostCents !== item.totalCostCents
    const locked = stockChanged ? await lockReason(before) : ''
    if (locked) throw new ItemSoldError(locked)
    // Only a changed cert is checked, so two devices' duplicates stay editable.
    if (certKey(item) !== certKey(before)) await assertNewCert(item)
    await db.items.put(item)
  })
}

export async function deleteItem(id: string): Promise<void> {
  await db.transaction('rw', db.items, db.acquisitions, db.transactions, db.tombstones, async () => {
    const item = await db.items.get(id)
    const locked = item ? await lockReason(item) : ''
    if (locked) throw new ItemSoldError(locked)
    await remove('items', [id])
    if (!item?.acquisitionId) return
    const left = await db.items.where('acquisitionId').equals(item.acquisitionId).count()
    if (left === 0) await remove('acquisitions', [item.acquisitionId])
  })
}

export function allItems(): Promise<Item[]> {
  return db.items.toArray()
}

/** What was paid for a bulk purchase, and the cost held by its other items. */
export async function purchaseContext(item: Item): Promise<{ paidCents: number; othersCents: number } | null> {
  if (!item.acquisitionId) return null
  const purchase = await db.acquisitions.get(item.acquisitionId)
  if (!purchase || purchase.kind !== 'bulk') return null
  const siblings = await db.items.where('acquisitionId').equals(purchase.id).toArray()
  const othersCents = siblings.reduce((sum, other) => (other.id === item.id ? sum : sum + other.totalCostCents), 0)
  return { paidCents: purchase.totalCostCents, othersCents }
}

export async function loadSettings(): Promise<Settings> {
  const [type, set] = await db.settings.bulkGet(['lastType', 'lastSet'])
  return { lastType: (type?.value as ItemType) ?? 'single', lastSet: set?.value ?? '' }
}

export function recentItems(limit = 10): Promise<Item[]> {
  return db.items.orderBy('createdAt').reverse().limit(limit).toArray()
}

export async function knownSets(): Promise<string[]> {
  const keys = await db.items.orderBy('set').uniqueKeys()
  return keys.map(String).filter(Boolean)
}
