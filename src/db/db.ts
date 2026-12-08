import Dexie, { type EntityTable, type Table } from 'dexie'
import type { BulkState } from '../domain/bulk'
import type { TradeState } from '../domain/trade'
import type { Acquisition, Expense, Item, ItemType, Show, Tombstone, Transaction } from '../domain/types'
import { SYNCED, trackChanges } from './stamp'

export interface Settings {
  lastType: ItemType
  lastSet: string
}

export interface SettingRow {
  key: keyof Settings
  value: string
}

export const db = new Dexie('card-inventory') as Dexie & {
  items: EntityTable<Item, 'id'>
  settings: Table<SettingRow, string>
  acquisitions: EntityTable<Acquisition, 'id'>
  drafts: Table<{ key: 'bulk'; value: BulkState } | { key: 'trade'; value: TradeState }, string>
  transactions: EntityTable<Transaction, 'id'>
  shows: EntityTable<Show, 'id'>
  expenses: EntityTable<Expense, 'id'>
  tombstones: Table<Tombstone, string>
}

// Never edit a released version; add version(2) for schema changes.
db.version(1).stores({
  items: 'id, type, set, certNumber, createdAt',
  settings: 'key',
})
db.version(2).stores({
  items: 'id, type, set, certNumber, createdAt, acquisitionId',
  acquisitions: 'id, createdAt',
  drafts: 'key',
})
db.version(3).stores({
  transactions: 'id, createdAt',
})
db.version(4).stores({
  shows: 'id, date',
  expenses: 'id, date, showId',
})
// Starts change tracking; records made before it are dated from their creation.
db.version(5)
  .stores({ tombstones: 'key, deletedAt' })
  .upgrade(async (upgrade) => {
    for (const name of SYNCED) {
      await upgrade
        .table(name)
        .toCollection()
        .modify((record) => {
          record.writtenAt ??= record.createdAt
          if (record.voidedAt !== undefined) record.editedAt = { voidedAt: record.voidedAt }
        })
    }
  })

for (const name of SYNCED) trackChanges(db.table(name))
