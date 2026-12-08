import type { BulkState } from '../domain/bulk'
import type { Acquisition, Item } from '../domain/types'
import { db } from './db'
import { remove } from './remove'
import { anySold, assertNewCert, ItemSoldError, remember } from './items'

/** Saves the purchase and its items and clears the draft, all or nothing. */
export async function savePurchase(acquisition: Acquisition, items: Item[]): Promise<void> {
  await db.transaction('rw', [db.items, db.acquisitions, db.settings, db.drafts, db.transactions], async () => {
    await db.acquisitions.add(acquisition)
    // One at a time, so two identical certs within the purchase are caught too.
    for (const item of items) {
      await assertNewCert(item)
      await db.items.add(item)
    }
    const last = items.at(-1)
    if (last) await remember(last)
    await db.drafts.delete('bulk')
  })
}

export async function deletePurchase(id: string): Promise<void> {
  await db.transaction('rw', db.items, db.acquisitions, db.transactions, db.tombstones, async () => {
    const ids = await db.items.where('acquisitionId').equals(id).primaryKeys()
    if (await anySold(ids)) throw new ItemSoldError('Something from this purchase has sold, so it cannot be undone.')
    await remove('items', ids)
    await remove('acquisitions', [id])
  })
}

export async function loadBulkDraft(): Promise<BulkState | undefined> {
  const row = await db.drafts.get('bulk')
  return row?.key === 'bulk' ? row.value : undefined
}

export async function saveBulkDraft(value: BulkState): Promise<void> {
  await db.drafts.put({ key: 'bulk', value })
}
