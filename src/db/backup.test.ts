import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { BackupError, exportCsv, importCsv, oversoldNames, type BackupData } from '../domain/backup'
import { readCsv, writeCsv } from '../domain/csv'
import { draftToItem, emptyDraft, type ItemDraft } from '../domain/draft'
import { readEverything, replaceEverything } from './backup'
import { db } from './db'
import { addItem } from './items'
import { savePurchase, saveBulkDraft } from './purchases'
import { recordSale, voidTransaction } from './sales'
import { addExpense, addShow } from './shows'
import { recordTrade } from './trades'
import { emptyBulk } from '../domain/bulk'

function make(id: string, changes: Partial<ItemDraft>) {
  const result = draftToItem(
    { ...emptyDraft, name: id, set: 'Base Set', unitCost: '3.33', ...changes },
    { id, createdAt: 1_700_000_000_123, today: '2026-12-08' },
  )
  if (!result.ok) throw new Error(JSON.stringify(result.errors))
  return result.item
}

/** The data itself, without sync bookkeeping, which an import renews. */
const content = (data: BackupData) =>
  JSON.parse(JSON.stringify(data, (key, value) => (key === 'writtenAt' || key === 'editedAt' ? undefined : value)))

const nasty = '=HYPERLINK("x"), "quoted"\nsecond line, Pokémon'

/** Every kind of record, built through the same functions the screens use. */
async function fill() {
  await addItem(make('single', { quantity: '3', cardNumber: '4/102', variant: '-', notes: nasty, askingPrice: '9' }))
  await addItem(make('slab', { type: 'slab', grade: '10', certNumber: '000123', name: "'tick", set: ' spaced ' }))
  await addItem(make('sealed', { type: 'sealed', name: '+box', notes: '@me' }))
  await savePurchase(
    { id: 'bulk', kind: 'bulk', date: '2026-12-01', totalCostCents: 100, notes: '', createdAt: 5 },
    [{ ...make('bought', {}), acquisitionId: 'bulk', totalCostCents: 100 }],
  )
  const sale = { date: '2026-12-08', notes: '', paymentMethod: 'Cash App' as const, totalCents: 500 }
  await recordSale({ ...sale, id: 'kept', createdAt: 10, lines: [{ itemId: 'single', quantity: 1 }] })
  await recordSale({ ...sale, id: 'undone', createdAt: 11, lines: [{ itemId: 'sealed', quantity: 1 }] })
  await voidTransaction('undone', 12)
  const trade = {
    date: '2026-12-08', notes: 'swap', valueOutCents: 2000, cashInCents: 0, cashOutCents: 0, createdAt: 20,
  }
  await recordTrade({
    ...trade, id: 'trade', acquisitionId: 'ta', out: [{ itemId: 'slab', quantity: 1 }],
    incoming: [{ item: make('got', {}), marketValueCents: 2500 }],
  })
  // A voided trade leaves history pointing at items that no longer exist.
  await recordTrade({
    ...trade, id: 'gone', acquisitionId: 'tb', createdAt: 21, out: [{ itemId: 'sealed', quantity: 1 }],
    incoming: [{ item: make('removed', {}), marketValueCents: 1 }],
  })
  await voidTransaction('gone', 22)
  await addShow({ id: 'show', name: 'Winter', date: '2026-12-08', endDate: '2026-12-09', createdAt: 30 })
  await addExpense({ id: 'e', date: '2026-12-08', showId: 'show', category: 'table_fee', amountCents: 6000, description: '', createdAt: 31 })
}

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('backup', () => {
  it('restores exactly what was exported', async () => {
    await fill()
    const before = await readEverything()
    const csv = exportCsv(before, 0)
    await db.delete()
    await db.open()
    await replaceEverything(importCsv(csv))
    expect(content(await readEverything())).toEqual(content(before))
  })

  it('replaces rather than merges, and drops unfinished drafts', async () => {
    const empty = exportCsv(await readEverything(), 0)
    await fill()
    await saveBulkDraft(emptyBulk())
    await replaceEverything(importCsv(empty))
    expect(await db.items.count()).toBe(0)
    expect(await db.transactions.count()).toBe(0)
    expect(await db.drafts.count()).toBe(0)
  })

  it('keeps current data if writing fails partway', async () => {
    await fill()
    const before = await readEverything()
    const broken = { ...before, expenses: [before.expenses[0]!, before.expenses[0]!] }
    await expect(replaceEverything(broken)).rejects.toThrow()
    expect(await readEverything()).toEqual(before)
  })

  it('neutralises formulas in the file', async () => {
    await fill()
    const cells = readCsv(exportCsv(await readEverything(), 0)).flat()
    expect(cells.filter((cell) => /^[=+\-@]/.test(cell))).toEqual([])
  })

  it('survives rows being reordered and blank rows added', async () => {
    await fill()
    const [header, ...rows] = readCsv(exportCsv(await readEverything(), 0))
    const data = importCsv(writeCsv([header!, ...rows.reverse(), header!.map(() => '')]))
    expect(data.transactions.find((t) => t.id === 'trade')!.linesIn).toHaveLength(1)
  })

  it('rejects damaged files with a reason', async () => {
    await fill()
    const rows = readCsv(exportCsv(await readEverything(), 0))
    const column = (name: string) => rows[0]!.indexOf(name)
    const edit = (record: string, name: string, value: string, parent?: string) => {
      const copy = rows.map((row) => [...row])
      copy.find((row) => row[0] === record && (!parent || row[column('parent_id')] === parent))![column(name)] = value
      return writeCsv(copy)
    }
    const without = (record: string) => writeCsv(rows.filter((row) => row[0] !== record))

    expect(() => importCsv('a,b\n1,2')).toThrow(/not a backup/)
    expect(() => importCsv('')).toThrow(BackupError)
    expect(() => importCsv(writeCsv(rows) + '"cut off')).toThrow(/quoted/)
    expect(() => importCsv(edit('item', 'total_cost', 'lots'))).toThrow(/Row \d+, total_cost/)
    expect(() => importCsv(edit('item', 'date', '12/8/2026'))).toThrow(/date/)
    expect(() => importCsv(edit('item', 'quantity', '0'))).toThrow(/quantity/)
    expect(() => importCsv(edit('transaction', 'payment_method', 'Card'))).toThrow(/payment_method/)
    expect(oversoldNames(importCsv(edit('line_out', 'quantity', '99', 'kept')))).toEqual(['single'])
    expect(() => importCsv(without('meta'))).toThrow(/version/)
    expect(() => importCsv(without('item'))).toThrow(/not in the file/)
    expect(() => importCsv(without('line_out'))).toThrow(/lost its item rows/)
    expect(() => importCsv(writeCsv([...rows, rows.find((row) => row[0] === 'item')!]))).toThrow(/twice/)
  })
})
