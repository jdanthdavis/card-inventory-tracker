export type ItemType = 'single' | 'slab' | 'sealed'

export const CONDITIONS = ['NM', 'LP', 'MP', 'HP', 'DMG'] as const
export type Condition = (typeof CONDITIONS)[number]

export const GRADERS = ['PSA', 'BGS', 'CGC', 'SGC', 'TAG', 'Other'] as const

export const PAYMENT_METHODS = ['Cash', 'Venmo', 'PayPal', 'Zelle', 'Cash App'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

/** Bookkeeping for syncing between devices. Filled in by the database. */
export interface Synced {
  /** When the whole record was written on a device: added or imported. */
  writtenAt?: number
  /** When each field changed since then. A field not listed dates from writtenAt. */
  editedAt?: Record<string, number>
}

/** Remembers a deletion so it can reach other devices. */
export interface Tombstone {
  key: string
  table: string
  recordId: string
  deletedAt: number
}

interface ItemBase extends Synced {
  id: string
  /** Product name for sealed items. */
  name: string
  set: string
  quantityAcquired: number
  /** Cost of the whole lot, in cents. Unit cost is derived from this. */
  totalCostCents: number
  /** Per unit, in cents. */
  askingPriceCents?: number
  /** YYYY-MM-DD, local time. */
  dateAcquired: string
  notes: string
  acquisitionId?: string
  /** Epoch milliseconds; orders the "recently added" list. */
  createdAt: number
}

export interface SingleItem extends ItemBase {
  type: 'single'
  cardNumber: string
  variant: string
  condition: Condition
}

export interface SlabItem extends ItemBase {
  type: 'slab'
  cardNumber: string
  grader: string
  grade: string
  certNumber: string
}

export interface SealedItem extends ItemBase {
  type: 'sealed'
}

export type Item = SingleItem | SlabItem | SealedItem

export interface LineOut {
  itemId: string
  /** Copied at the time, so history still reads right if the item changes. */
  name: string
  detail: string
  quantity: number
  /** Revenue for the whole line. */
  valueCents: number
  /** Cost of the units sold, frozen at the time of sale. */
  costCents: number
}

/** An item received in a trade, copied for history. */
export interface LineIn {
  itemId: string
  name: string
  detail: string
  quantity: number
  /** Cost basis given to the whole line. */
  costCents: number
  /** Per unit, as entered. */
  marketValueCents: number
}

export interface Transaction extends Synced {
  id: string
  kind: 'sale' | 'trade'
  date: string
  notes: string
  /** Absent for a trade with no cash. */
  paymentMethod?: PaymentMethod
  showId?: string
  /** Trades only: what came in. */
  linesIn?: LineIn[]
  acquisitionId?: string
  cashInCents: number
  cashOutCents: number
  linesOut: LineOut[]
  createdAt: number
  /** Set when undone; voided records are kept but ignored. */
  voidedAt?: number
}

/** Items that arrived together and had one total cost split across them. */
export interface Acquisition extends Synced {
  id: string
  kind: 'bulk' | 'trade'
  date: string
  totalCostCents: number
  notes: string
  createdAt: number
}

export interface Show extends Synced {
  id: string
  name: string
  /** First day, YYYY-MM-DD. */
  date: string
  /** Last day; the same as date for a one-day show. */
  endDate: string
  createdAt: number
}

export type ExpenseCategory = 'table_fee' | 'other'

export interface Expense extends Synced {
  id: string
  date: string
  showId?: string
  category: ExpenseCategory
  amountCents: number
  description: string
  createdAt: number
}
