import Dexie, { type Table } from 'dexie'

/** Tables whose records will be copied between devices. */
export const SYNCED = ['items', 'acquisitions', 'transactions', 'shows', 'expenses'] as const
export type SyncedTable = (typeof SYNCED)[number]

const METADATA = ['writtenAt', 'editedAt']

type Record_ = { writtenAt?: number; editedAt?: Record<string, number> }

/**
 * Notes when each record was written and when each field last changed. Done in
 * database hooks so that no screen or function can forget to.
 */
export function trackChanges(table: Table) {
  table.hook('creating', (_key, record: Record_) => {
    record.writtenAt ??= Date.now()
  })
  table.hook('updating', (changes, _key, before: Record_) => {
    const mods = changes as Record<string, unknown>
    const changed = Object.keys(mods).filter(
      (path) =>
        !METADATA.includes(path.split('.')[0]!) &&
        JSON.stringify(Dexie.getByKeyPath(before, path)) !== JSON.stringify(mods[path]),
    )
    // put() replaces the whole record, so the metadata has to be carried over.
    const writtenAt = (mods.writtenAt as number | undefined) ?? before.writtenAt
    let editedAt = (mods.editedAt as Record_['editedAt']) ?? before.editedAt
    if (changed.length > 0) {
      const now = Date.now()
      editedAt = { ...editedAt, ...Object.fromEntries(changed.map((path) => [path.split('.')[0]!, now])) }
    }
    return { ...(writtenAt !== undefined && { writtenAt }), ...(editedAt && { editedAt }) }
  })
}
