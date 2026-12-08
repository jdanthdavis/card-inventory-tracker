import { draftToItem, emptyDraft, type ItemDraft } from './draft'
import { parseMoney } from './money'
import { splitCost, type SplitMethod, type SplitResult } from './split'
import type { Acquisition, Item } from './types'

export interface BulkLine {
  id: string
  draft: ItemDraft
  /** Typed cost for the whole line; empty means "split it for me". */
  fixedCost: string
}

/** Everything on the bulk screen. Saved as you type, so closing the app loses nothing. */
export interface BulkState {
  total: string
  /** Empty means "today". */
  date: string
  notes: string
  method: SplitMethod
  lines: BulkLine[]
  /** The item being typed. */
  entry: ItemDraft
  /** The line the entry will replace, if editing. */
  editingId: string | null
}

export function emptyBulk(entry: Partial<ItemDraft> = {}): BulkState {
  return {
    total: '',
    date: '',
    notes: '',
    method: 'asking',
    lines: [],
    entry: { ...emptyDraft, ...entry },
    editingId: null,
  }
}

/** An untouched purchase starts on whatever set and type were used last. */
export function followLastUsed(state: BulkState, last: Pick<ItemDraft, 'type' | 'set'>): BulkState {
  const started = state.total || state.notes || state.lines.length > 0 || state.entry.name
  return started ? state : { ...state, entry: { ...state.entry, ...last } }
}

export function splitBulk(state: BulkState): SplitResult {
  const total = parseMoney(state.total)
  if (total === null) return { ok: false, message: 'Enter the total you paid.' }
  const lines = []
  for (const line of state.lines) {
    const typed = line.fixedCost.trim()
    const fixedCents = typed ? parseMoney(typed) : undefined
    if (fixedCents === null) return { ok: false, message: `Fix the cost entered for ${line.draft.name}.` }
    lines.push({
      quantity: Number(line.draft.quantity),
      askingPriceCents: parseMoney(line.draft.askingPrice) ?? undefined,
      fixedCents,
    })
  }
  return splitCost(total, lines, state.method)
}

export type BulkResult =
  | { ok: true; acquisition: Acquisition; items: Item[] }
  | { ok: false; message: string }

export function buildPurchase(
  state: BulkState,
  meta: { now: number; today: string; newId: () => string },
): BulkResult {
  // Otherwise a typed-but-not-added item would silently be left out.
  if (state.editingId !== null || state.entry.name.trim()) {
    return { ok: false, message: 'Finish the item you are typing: add it to the list or clear it.' }
  }
  const split = splitBulk(state)
  if (!split.ok) return split

  const date = state.date || meta.today
  const acquisition: Acquisition = {
    id: meta.newId(),
    kind: 'bulk',
    date,
    totalCostCents: parseMoney(state.total)!,
    notes: state.notes.trim(),
    createdAt: meta.now,
  }
  const items: Item[] = []
  for (const [index, line] of state.lines.entries()) {
    const result = draftToItem(
      { ...line.draft, dateAcquired: date },
      { id: meta.newId(), createdAt: meta.now + index, today: meta.today, totalCostCents: split.shares[index]! },
    )
    if (!result.ok) return { ok: false, message: `Edit ${line.draft.name || 'the unnamed item'}: it has a problem.` }
    items.push({ ...result.item, acquisitionId: acquisition.id })
  }
  return { ok: true, acquisition, items }
}
