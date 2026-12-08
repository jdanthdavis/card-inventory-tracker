import { PAYMENT_METHODS, type Expense, type PaymentMethod, type Show, type Transaction } from './types'

export type Scope =
  | { kind: 'all' }
  | { kind: 'show'; showId: string }
  /** Either end may be empty, meaning open. */
  | { kind: 'dates'; from: string; to: string }

export function inScope(record: { date: string; showId?: string }, scope: Scope): boolean {
  if (scope.kind === 'all') return true
  if (scope.kind === 'show') return record.showId === scope.showId
  return (!scope.from || record.date >= scope.from) && (!scope.to || record.date <= scope.to)
}

export interface Totals {
  salesRevenueCents: number
  tradeRevenueCents: number
  revenueCents: number
  costOfGoodsCents: number
  grossProfitCents: number
  tableFeeCents: number
  otherExpenseCents: number
  netProfitCents: number
  /** Cash actually received, by payment method. */
  received: Record<PaymentMethod, number>
  /** Cash you added to trades, by payment method. */
  paid: Record<PaymentMethod, number>
}

const byMethod = () =>
  Object.fromEntries(PAYMENT_METHODS.map((method) => [method, 0])) as Record<PaymentMethod, number>

export function summarize(transactions: Transaction[], expenses: Expense[], scope: Scope): Totals {
  let salesRevenueCents = 0
  let tradeRevenueCents = 0
  let costOfGoodsCents = 0
  const received = byMethod()
  const paid = byMethod()
  for (const record of transactions) {
    if (record.voidedAt !== undefined || !inScope(record, scope)) continue
    for (const line of record.linesOut) {
      if (record.kind === 'sale') salesRevenueCents += line.valueCents
      else tradeRevenueCents += line.valueCents
      costOfGoodsCents += line.costCents
    }
    if (record.paymentMethod) {
      received[record.paymentMethod] += record.cashInCents
      paid[record.paymentMethod] += record.cashOutCents
    }
  }
  let tableFeeCents = 0
  let otherExpenseCents = 0
  for (const expense of expenses) {
    if (!inScope(expense, scope)) continue
    if (expense.category === 'table_fee') tableFeeCents += expense.amountCents
    else otherExpenseCents += expense.amountCents
  }
  const revenueCents = salesRevenueCents + tradeRevenueCents
  const grossProfitCents = revenueCents - costOfGoodsCents
  return {
    salesRevenueCents,
    tradeRevenueCents,
    revenueCents,
    costOfGoodsCents,
    grossProfitCents,
    tableFeeCents,
    otherExpenseCents,
    netProfitCents: grossProfitCents - tableFeeCents - otherExpenseCents,
    received,
    paid,
  }
}

/**
 * The show a record belongs to. A null choice, or one whose show was removed,
 * means whichever show covers the date; empty means none.
 */
export function resolveShow(choice: string | null, date: string, shows: Show[]): string {
  if (choice === '') return ''
  if (choice && shows.some((show) => show.id === choice)) return choice
  const covering = shows.filter((show) => show.date <= date && date <= show.endDate)
  return covering.sort((a, b) => b.createdAt - a.createdAt)[0]?.id ?? ''
}
