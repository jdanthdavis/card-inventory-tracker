import { parseMoney } from './money'
import type { Condition, Item, ItemType } from './types'

/** Raw form state: everything is text until validated. */
export interface ItemDraft {
  type: ItemType
  name: string
  set: string
  cardNumber: string
  variant: string
  condition: Condition
  grader: string
  grade: string
  certNumber: string
  quantity: string
  unitCost: string
  askingPrice: string
  /** Empty means "today". */
  dateAcquired: string
  notes: string
}

export const emptyDraft: ItemDraft = {
  type: 'single',
  name: '',
  set: '',
  cardNumber: '',
  variant: '',
  condition: 'NM',
  grader: 'PSA',
  grade: '',
  certNumber: '',
  quantity: '1',
  unitCost: '',
  askingPrice: '',
  dateAcquired: '',
  notes: '',
}

const amount = (cents: number) => (cents / 100).toFixed(2)

/** Fills the form from a saved item. Cost is edited as a lot total, not here. */
export function itemToDraft(item: Item): ItemDraft {
  const draft: ItemDraft = {
    ...emptyDraft,
    type: item.type,
    name: item.name,
    set: item.set,
    quantity: String(item.quantityAcquired),
    askingPrice: item.askingPriceCents === undefined ? '' : amount(item.askingPriceCents),
    dateAcquired: item.dateAcquired,
    notes: item.notes,
  }
  if (item.type === 'single') {
    const { cardNumber, variant, condition } = item
    return { ...draft, cardNumber, variant, condition }
  }
  if (item.type === 'slab') {
    const { cardNumber, grader, grade, certNumber } = item
    return { ...draft, cardNumber, grader, grade, certNumber }
  }
  return draft
}

/** Clears what differs between cards; keeps what usually repeats in a stack. */
export function nextDraft(saved: ItemDraft): ItemDraft {
  const { type, set, condition, grader, dateAcquired } = saved
  return { ...emptyDraft, type, set, condition, grader, dateAcquired }
}

export type DraftErrors = Partial<Record<keyof ItemDraft, string>>

export type DraftResult =
  | { ok: true; item: Item }
  | { ok: false; errors: DraftErrors }

export function draftToItem(
  draft: ItemDraft,
  meta: {
    id: string
    createdAt: number
    today: string
    /** Set when the cost comes from a bulk split instead of "cost each". */
    totalCostCents?: number
  },
): DraftResult {
  const errors: DraftErrors = {}
  const name = draft.name.trim()
  if (!name) errors.name = 'Enter a name'

  const quantity = /^\d+$/.test(draft.quantity.trim()) ? Number(draft.quantity) : 0
  if (quantity < 1 || quantity > 100_000) errors.quantity = 'Enter a whole number, 1 or more'

  const unitCost = parseMoney(draft.unitCost)
  // Required, because a blank saved as $0 would overstate profit later.
  if (unitCost === null && meta.totalCostCents === undefined) errors.unitCost = 'Enter a cost (0 if free)'

  let askingPrice: number | undefined
  if (draft.askingPrice.trim()) {
    const parsed = parseMoney(draft.askingPrice)
    if (parsed === null) errors.askingPrice = 'Enter an amount like 12.50'
    else askingPrice = parsed
  }

  const certNumber = draft.certNumber.trim()
  if (draft.type === 'slab') {
    if (!draft.grade.trim()) errors.grade = 'Enter a grade'
    if (certNumber && quantity > 1) errors.quantity = 'A slab with a cert number must be quantity 1'
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors }

  const base = {
    id: meta.id,
    name,
    set: draft.set.trim(),
    quantityAcquired: quantity,
    totalCostCents: meta.totalCostCents ?? unitCost! * quantity,
    askingPriceCents: askingPrice,
    dateAcquired: draft.dateAcquired || meta.today,
    notes: draft.notes.trim(),
    createdAt: meta.createdAt,
  }
  const cardNumber = draft.cardNumber.trim()

  switch (draft.type) {
    case 'single':
      return {
        ok: true,
        item: { ...base, type: 'single', cardNumber, variant: draft.variant.trim(), condition: draft.condition },
      }
    case 'slab':
      return {
        ok: true,
        item: { ...base, type: 'slab', cardNumber, grader: draft.grader, grade: draft.grade.trim(), certNumber },
      }
    case 'sealed':
      return { ok: true, item: { ...base, type: 'sealed' } }
  }
}
