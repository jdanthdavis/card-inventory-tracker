import { readCsv, writeCsv } from './csv'
import { parseMoney } from './money'
import { stockMap, stockOf } from './stock'
import {
  CONDITIONS,
  PAYMENT_METHODS,
  type Acquisition,
  type Expense,
  type Item,
  type LineIn,
  type LineOut,
  type Show,
  type Transaction,
} from './types'

export interface BackupData {
  items: Item[]
  acquisitions: Acquisition[]
  transactions: Transaction[]
  shows: Show[]
  expenses: Expense[]
  settings: { key: 'lastType' | 'lastSet'; value: string }[]
}

const VERSION = '1'

const COLUMNS = [
  'record_type', 'id', 'parent_id', 'kind', 'type', 'name', 'set', 'card_number', 'variant', 'condition',
  'grader', 'grade', 'cert_number', 'quantity', 'total_cost', 'asking_price', 'date', 'end_date', 'notes',
  'detail', 'acquisition_id', 'show_id', 'item_id', 'payment_method', 'cash_in', 'cash_out', 'value', 'cost',
  'market_value', 'category', 'amount', 'created_at', 'voided_at', 'version',
] as const

type Column = (typeof COLUMNS)[number]
type Row = Partial<Record<Column, string>>

// Spreadsheets run cells starting with these as formulas. A leading apostrophe
// stops that; import removes exactly the one added here.
const RISKY = /^[=+\-@\t\r']/
const guard = (text: string) => (RISKY.test(text) ? `'${text}` : text)
const unguard = (text: string) => (text.startsWith("'") && RISKY.test(text.slice(1)) ? text.slice(1) : text)

const money = (cents: number) => (cents / 100).toFixed(2)
const stamp = (ms: number) => new Date(ms).toISOString()

export function exportCsv(data: BackupData, now: number): string {
  const rows: Row[] = [{ record_type: 'meta', version: VERSION, created_at: stamp(now) }]

  for (const item of data.items) {
    rows.push({
      record_type: 'item',
      id: item.id,
      type: item.type,
      name: item.name,
      set: item.set,
      ...(item.type !== 'sealed' && { card_number: item.cardNumber }),
      ...(item.type === 'single' && { variant: item.variant, condition: item.condition }),
      ...(item.type === 'slab' && { grader: item.grader, grade: item.grade, cert_number: item.certNumber }),
      quantity: String(item.quantityAcquired),
      total_cost: money(item.totalCostCents),
      asking_price: item.askingPriceCents === undefined ? '' : money(item.askingPriceCents),
      date: item.dateAcquired,
      notes: item.notes,
      acquisition_id: item.acquisitionId,
      created_at: stamp(item.createdAt),
    })
  }
  for (const a of data.acquisitions) {
    rows.push({
      record_type: 'acquisition', id: a.id, kind: a.kind, date: a.date, total_cost: money(a.totalCostCents),
      notes: a.notes, created_at: stamp(a.createdAt),
    })
  }
  for (const t of data.transactions) {
    rows.push({
      record_type: 'transaction', id: t.id, kind: t.kind, date: t.date, notes: t.notes,
      payment_method: t.paymentMethod, cash_in: money(t.cashInCents), cash_out: money(t.cashOutCents),
      show_id: t.showId, acquisition_id: t.acquisitionId, created_at: stamp(t.createdAt),
      voided_at: t.voidedAt === undefined ? '' : stamp(t.voidedAt),
    })
    for (const line of t.linesOut) {
      rows.push({
        record_type: 'line_out', parent_id: t.id, item_id: line.itemId, name: line.name, detail: line.detail,
        quantity: String(line.quantity), value: money(line.valueCents), cost: money(line.costCents),
      })
    }
    for (const line of t.linesIn ?? []) {
      rows.push({
        record_type: 'line_in', parent_id: t.id, item_id: line.itemId, name: line.name, detail: line.detail,
        quantity: String(line.quantity), cost: money(line.costCents), market_value: money(line.marketValueCents),
      })
    }
  }
  for (const s of data.shows) {
    rows.push({ record_type: 'show', id: s.id, name: s.name, date: s.date, end_date: s.endDate, created_at: stamp(s.createdAt) })
  }
  for (const e of data.expenses) {
    rows.push({
      record_type: 'expense', id: e.id, date: e.date, show_id: e.showId, category: e.category,
      amount: money(e.amountCents), notes: e.description, created_at: stamp(e.createdAt),
    })
  }
  for (const setting of data.settings) {
    rows.push({ record_type: 'setting', id: setting.key, name: setting.value })
  }

  // The BOM makes Excel read accented names correctly.
  return '﻿' + writeCsv([[...COLUMNS], ...rows.map((row) => COLUMNS.map((column) => guard(row[column] ?? '')))])
}

export class BackupError extends Error {}

/** Typed access to one row; every failure names the row and column. */
function reader(cells: Map<string, string>, line: number) {
  const fail = (column: Column, problem: string): never => {
    throw new BackupError(`Row ${line}, ${column}: ${problem}.`)
  }
  const text = (column: Column) => unguard(cells.get(column) ?? '')
  const required = (column: Column) => text(column) || fail(column, 'is empty')
  const oneOf = <T extends string>(column: Column, allowed: readonly T[]): T => {
    const value = text(column) as T
    return allowed.includes(value) ? value : fail(column, `should be one of ${allowed.join(', ')}`)
  }
  const cents = (column: Column) => parseMoney(text(column)) ?? fail(column, 'is not an amount like 12.50')
  const date = (column: Column) => {
    const value = text(column)
    const real = /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))
    return real ? value : fail(column, 'is not a date like 2026-12-31')
  }
  const time = (column: Column) => {
    const ms = Date.parse(text(column))
    return Number.isNaN(ms) ? fail(column, 'is not a timestamp') : ms
  }
  const quantity = (column: Column) => {
    const value = Number(text(column))
    return Number.isInteger(value) && value >= 1 ? value : fail(column, 'is not a whole number, 1 or more')
  }
  /** Adds a key only when the cell has something in it. */
  const optional = <K extends string, V>(key: K, column: Column, read: (column: Column) => V) =>
    (text(column) ? { [key]: read(column) } : {}) as { [P in K]?: V }
  return { text, required, oneOf, cents, date, time, quantity, optional }
}

/** Reads a whole backup, or throws without returning any of it. */
export function importCsv(csv: string): BackupData {
  let rows: string[][]
  try {
    rows = readCsv(csv)
  } catch (error) {
    throw new BackupError((error as Error).message)
  }
  const header = rows[0] ?? []
  const missing = COLUMNS.filter((column) => !header.includes(column))
  if (missing.length > 0) throw new BackupError('This is not a backup file from this app.')

  const data: BackupData = { items: [], acquisitions: [], transactions: [], shows: [], expenses: [], settings: [] }
  const lines: { parent: string; row: number; out?: LineOut; in?: LineIn }[] = []
  let versioned = false

  for (const [index, row] of rows.entries()) {
    // Spreadsheets often leave blank rows behind.
    if (index === 0 || row.every((cell) => cell === '')) continue
    const r = reader(new Map(header.map((column, i) => [column, row[i] ?? ''])), index + 1)
    const record = r.text('record_type')

    if (record === 'meta') {
      if (r.text('version') !== VERSION) throw new BackupError('This backup was made by a different version of the app.')
      versioned = true
    } else if (record === 'item') {
      const base = {
        id: r.required('id'),
        name: r.required('name'),
        set: r.text('set'),
        quantityAcquired: r.quantity('quantity'),
        totalCostCents: r.cents('total_cost'),
        ...r.optional('askingPriceCents', 'asking_price', r.cents),
        dateAcquired: r.date('date'),
        notes: r.text('notes'),
        ...r.optional('acquisitionId', 'acquisition_id', r.text),
        createdAt: r.time('created_at'),
      }
      const type = r.oneOf('type', ['single', 'slab', 'sealed'])
      const cardNumber = r.text('card_number')
      if (type === 'single') {
        data.items.push({ ...base, type, cardNumber, variant: r.text('variant'), condition: r.oneOf('condition', CONDITIONS) })
      } else if (type === 'slab') {
        data.items.push({ ...base, type, cardNumber, grader: r.text('grader'), grade: r.text('grade'), certNumber: r.text('cert_number') })
      } else data.items.push({ ...base, type })
    } else if (record === 'acquisition') {
      data.acquisitions.push({
        id: r.required('id'), kind: r.oneOf('kind', ['bulk', 'trade']), date: r.date('date'),
        totalCostCents: r.cents('total_cost'), notes: r.text('notes'), createdAt: r.time('created_at'),
      })
    } else if (record === 'transaction') {
      const kind = r.oneOf('kind', ['sale', 'trade'])
      const method = (column: Column) => r.oneOf(column, PAYMENT_METHODS)
      data.transactions.push({
        id: r.required('id'),
        kind,
        date: r.date('date'),
        notes: r.text('notes'),
        ...(kind === 'sale'
          ? { paymentMethod: method('payment_method') }
          : r.optional('paymentMethod', 'payment_method', method)),
        cashInCents: r.cents('cash_in'),
        cashOutCents: r.cents('cash_out'),
        ...r.optional('showId', 'show_id', r.text),
        ...r.optional('acquisitionId', 'acquisition_id', r.text),
        createdAt: r.time('created_at'),
        ...r.optional('voidedAt', 'voided_at', r.time),
        linesOut: [],
        ...(kind === 'trade' && { linesIn: [] }),
      })
    } else if (record === 'line_out' || record === 'line_in') {
      const line = {
        itemId: r.required('item_id'), name: r.text('name'), detail: r.text('detail'),
        quantity: r.quantity('quantity'), costCents: r.cents('cost'),
      }
      lines.push({
        parent: r.required('parent_id'),
        row: index + 1,
        ...(record === 'line_out'
          ? { out: { ...line, valueCents: r.cents('value') } }
          : { in: { ...line, marketValueCents: r.cents('market_value') } }),
      })
    } else if (record === 'show') {
      data.shows.push({
        id: r.required('id'), name: r.required('name'), date: r.date('date'), endDate: r.date('end_date'),
        createdAt: r.time('created_at'),
      })
    } else if (record === 'expense') {
      data.expenses.push({
        id: r.required('id'), date: r.date('date'), ...r.optional('showId', 'show_id', r.text),
        category: r.oneOf('category', ['table_fee', 'other']), amountCents: r.cents('amount'),
        description: r.text('notes'), createdAt: r.time('created_at'),
      })
    } else if (record === 'setting') {
      data.settings.push({ key: r.oneOf('id', ['lastType', 'lastSet']), value: r.text('name') })
    } else {
      throw new BackupError(`Row ${index + 1}: unknown record_type "${record}".`)
    }
  }

  if (!versioned) throw new BackupError('The backup is missing its version row.')
  attachLines(data, lines)
  check(data)
  return data
}

function attachLines(data: BackupData, lines: { parent: string; row: number; out?: LineOut; in?: LineIn }[]) {
  const byId = new Map(data.transactions.map((t) => [t.id, t]))
  for (const line of lines) {
    const parent = byId.get(line.parent)
    if (!parent) throw new BackupError(`Row ${line.row}: its sale or trade is not in the file.`)
    if (line.out) parent.linesOut.push(line.out)
    else if (parent.linesIn) parent.linesIn.push(line.in!)
    else throw new BackupError(`Row ${line.row}: only a trade can have incoming items.`)
  }
}

/** Catches damage that would silently give wrong stock or profit. */
function check(data: BackupData) {
  const tables: [string, ({ id: string } | { key: string })[]][] = Object.entries(data)
  for (const [label, records] of tables) {
    const ids = records.map((record) => ('key' in record ? record.key : record.id))
    if (new Set(ids).size !== ids.length) throw new BackupError(`The file lists the same entry twice in ${label}.`)
  }
  if (data.transactions.some((t) => t.linesOut.length === 0)) {
    throw new BackupError('A sale or trade has lost its item rows.')
  }
  const items = new Set(data.items.map((item) => item.id))
  for (const id of stockMap(data.transactions).keys()) {
    if (!items.has(id)) throw new BackupError('A sale or trade refers to an item that is not in the file.')
  }
}

/** Allowed, but worth warning about before importing. */
export function oversoldNames(data: BackupData): string[] {
  const sold = stockMap(data.transactions)
  return data.items.filter((item) => stockOf(item, sold).oversold > 0).map((item) => item.name)
}
