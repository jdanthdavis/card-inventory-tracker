import { draftToItem, emptyDraft, type ItemDraft } from './draft'
import { parseMoney } from './money'
import { allocate } from './split'
import type { Item, PaymentMethod } from './types'

export type CashDirection = 'none' | 'receive' | 'pay'

export interface IncomingLine {
  id: string
  draft: ItemDraft
  /** Per unit, as typed. */
  marketValue: string
}

/** Everything on the trade screen, saved as you type. */
export interface TradeState {
  out: { itemId: string; quantity: string }[]
  /** Null means "not typed yet": show the asking total. */
  valueOut: string | null
  direction: CashDirection
  cash: string
  method: PaymentMethod | ''
  /** Empty means "today". */
  date: string
  /** Null or missing means "match the date"; empty means no show. */
  showId?: string | null
  notes: string
  incoming: IncomingLine[]
  entry: ItemDraft
  entryValue: string
  editingId: string | null
}

export function emptyTrade(entry: Partial<ItemDraft> = {}): TradeState {
  return {
    out: [], valueOut: null, direction: 'none', cash: '', method: '', date: '', notes: '',
    incoming: [], entry: { ...emptyDraft, ...entry }, entryValue: '', editingId: null,
  }
}

/** Cost basis of everything received: what you gave, less cash you got back. */
export function incomingCost(valueOutCents: number, cashInCents: number, cashOutCents: number): number {
  return valueOutCents + cashOutCents - cashInCents
}

/** Splits the cost by market value × quantity, or null if there is no value to split by. */
export function splitIncoming(costCents: number, lines: { quantity: number; marketValueCents: number }[]): number[] | null {
  const weights = lines.map((line) => line.marketValueCents * line.quantity)
  return weights.some((weight) => weight > 0) ? allocate(costCents, weights) : null
}

export interface Incoming {
  /** Its totalCostCents is filled in when the trade is recorded. */
  item: Item
  marketValueCents: number
}

export type TradeParts =
  | {
      ok: true
      date: string
      notes: string
      paymentMethod?: PaymentMethod
      valueOutCents: number
      cashInCents: number
      cashOutCents: number
      incoming: Incoming[]
    }
  | { ok: false; message: string }

/** Validates the screen. valueOutText is what the value field currently shows. */
export function buildTrade(
  state: TradeState,
  valueOutText: string,
  meta: { now: number; today: string; newId: () => string },
): TradeParts {
  const fail = (message: string) => ({ ok: false as const, message })
  if (state.out.length === 0) return fail('Add what you are giving. If you are only paying cash, use Bulk or Add.')
  if (state.incoming.length === 0) return fail('Add what you are getting. If you are only getting cash, use Sell.')
  if (state.editingId !== null || state.entry.name.trim()) {
    return fail('Finish the incoming item you are typing: add it to the list or clear it.')
  }
  const valueOutCents = parseMoney(valueOutText)
  if (valueOutCents === null) return fail('Enter the agreed value of what you are giving.')

  let cash = 0
  if (state.direction !== 'none') {
    const parsed = parseMoney(state.cash)
    if (!parsed) return fail('Enter the cash amount, or choose "No cash".')
    if (!state.method) return fail('Choose how the cash was paid.')
    cash = parsed
  }
  const cashInCents = state.direction === 'receive' ? cash : 0
  const cashOutCents = state.direction === 'pay' ? cash : 0
  if (incomingCost(valueOutCents, cashInCents, cashOutCents) < 0) {
    return fail('You are getting more cash than the value you are giving. Raise that value.')
  }

  const date = state.date || meta.today
  const incoming: Incoming[] = []
  for (const [index, line] of state.incoming.entries()) {
    const marketValueCents = parseMoney(line.marketValue)
    const result = draftToItem(
      { ...line.draft, dateAcquired: date },
      { id: meta.newId(), createdAt: meta.now + index, today: meta.today, totalCostCents: 0 },
    )
    if (!result.ok || marketValueCents === null) {
      return fail(`Edit ${line.draft.name || 'the unnamed item'}: it needs fixing.`)
    }
    incoming.push({ item: result.item, marketValueCents })
  }
  if (incoming.every((line) => line.marketValueCents === 0)) {
    return fail('Give at least one incoming item a market value above 0.')
  }

  return {
    ok: true,
    date,
    notes: state.notes.trim(),
    paymentMethod: cash ? state.method || undefined : undefined,
    valueOutCents,
    cashInCents,
    cashOutCents,
    incoming,
  }
}
