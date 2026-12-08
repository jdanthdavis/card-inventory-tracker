import type { BackupData } from '../domain/backup'
import { db } from './db'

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

/** Swaps all data for the backup's. If anything fails, nothing changes. */
export async function replaceEverything(data: BackupData): Promise<void> {
  await db.transaction('rw', [...tables(), db.drafts], async () => {
    // Unfinished drafts point at items that may no longer exist.
    await Promise.all([...tables(), db.drafts].map((table) => table.clear()))
    await db.items.bulkAdd(data.items)
    await db.acquisitions.bulkAdd(data.acquisitions)
    await db.transactions.bulkAdd(data.transactions)
    await db.shows.bulkAdd(data.shows)
    await db.expenses.bulkAdd(data.expenses)
    await db.settings.bulkAdd(data.settings)
  })
}
