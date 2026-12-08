import type { BackupData } from '../domain/backup'
import { db } from './db'
import { remove, tombstoneKey } from './remove'
import { SYNCED } from './stamp'

const tables = () => [db.items, db.acquisitions, db.transactions, db.shows, db.expenses, db.settings]

export async function readEverything(): Promise<BackupData> {
  // One transaction, so the file can't catch a half-recorded trade.
  return db.transaction('r', tables(), async () => ({
    items: await db.items.toArray(),
    acquisitions: await db.acquisitions.toArray(),
    transactions: await db.transactions.toArray(),
    shows: await db.shows.toArray(),
    expenses: await db.expenses.toArray(),
    settings: await db.settings.toArray(),
  })) as Promise<BackupData>
}

/**
 * Swaps all data for the backup's. If anything fails, nothing changes. Restored
 * records are dated now and missing ones are marked deleted, so that syncing
 * will carry the restore to other devices rather than undo it.
 */
export async function replaceEverything(data: BackupData): Promise<void> {
  await db.transaction('rw', [...tables(), db.drafts, db.tombstones], async () => {
    const writtenAt = Date.now()
    for (const name of SYNCED) {
      const records = data[name].map(({ editedAt: _, ...record }) => ({ ...record, writtenAt }))
      const kept = new Set(records.map((record) => record.id))
      const current = (await db.table(name).toCollection().primaryKeys()) as string[]
      await remove(name, current.filter((id) => !kept.has(id)))
      await db.tombstones.bulkDelete([...kept].map((id) => tombstoneKey(name, id)))
      await db.table(name).clear()
      await db.table(name).bulkAdd(records)
    }
    // Settings and unfinished drafts belong to this device and are not synced.
    // Drafts point at items that may no longer exist.
    await db.settings.clear()
    await db.settings.bulkAdd(data.settings)
    await db.drafts.clear()
  })
}
