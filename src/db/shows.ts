import type { Expense, Show } from '../domain/types'
import { db } from './db'
import { remove } from './remove'

/** Newest first. */
export function allShows(): Promise<Show[]> {
  return db.shows.orderBy('date').reverse().toArray()
}

/**
 * Adds a show, its table fee if given, and assigns it anything unassigned from
 * its dates. Returns how many existing records were assigned.
 */
export async function addShow(show: Show, tableFee?: Expense): Promise<number> {
  return db.transaction('rw', db.shows, db.expenses, db.transactions, async () => {
    await db.shows.add(show)
    const unassigned = (record: { date: string; showId?: string }) =>
      !record.showId && record.date >= show.date && record.date <= show.endDate
    const sales = await db.transactions.toCollection().filter(unassigned).modify({ showId: show.id })
    const expenses = await db.expenses.toCollection().filter(unassigned).modify({ showId: show.id })
    if (tableFee) await db.expenses.add({ ...tableFee, showId: show.id })
    return sales + expenses
  })
}

/** Removes the show only; its sales, trades and expenses are kept. */
export async function removeShow(id: string): Promise<void> {
  await db.transaction('rw', db.shows, db.expenses, db.transactions, db.tombstones, async () => {
    await remove('shows', [id])
    const drop = (record: { showId?: string }) => {
      delete record.showId
    }
    await db.transactions.toCollection().filter((record) => record.showId === id).modify(drop)
    await db.expenses.where('showId').equals(id).modify(drop)
  })
}

export async function addExpense(expense: Expense): Promise<void> {
  await db.expenses.add(expense)
}

export async function removeExpense(id: string): Promise<void> {
  await db.transaction('rw', db.expenses, db.tombstones, () => remove('expenses', [id]))
}

export async function ledger() {
  const [transactions, expenses] = await Promise.all([db.transactions.toArray(), db.expenses.toArray()])
  return { transactions, expenses }
}
