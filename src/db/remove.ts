import { db } from './db'
import type { SyncedTable } from './stamp'

export const tombstoneKey = (table: SyncedTable, id: string) => `${table}:${id}`

/**
 * Deletes records and remembers that they were deleted, so other devices can be
 * told. Use this for every delete. Call inside a transaction that includes the
 * table and tombstones.
 */
export async function remove(table: SyncedTable, ids: string[]): Promise<void> {
  const existing = (await db.table(table).bulkGet(ids)).flatMap((record, i) => (record ? [ids[i]!] : []))
  const deletedAt = Date.now()
  await db.table(table).bulkDelete(existing)
  await db.tombstones.bulkPut(
    existing.map((recordId) => ({ key: tombstoneKey(table, recordId), table, recordId, deletedAt })),
  )
}
