import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { allShows, ledger, removeExpense, removeShow } from '../db/shows'
import { formatMoney } from '../domain/money'
import { inScope, summarize, type Scope } from '../domain/summary'
import { PAYMENT_METHODS } from '../domain/types'
import { Choices } from './Choices'
import { ConfirmButton } from './ConfirmButton'
import { ExpenseForm } from './ExpenseForm'
import { Field } from './Field'
import { Select } from './Select'
import { ShowForm } from './ShowForm'

const PERIODS = [
  { value: 'all', label: 'All time' },
  { value: 'show', label: 'By show' },
  { value: 'dates', label: 'By dates' },
] as const

function Row({ label, cents, kind }: { label: string; cents: number; kind?: 'sub' | 'total' | 'net' }) {
  return (
    <tr className={kind}>
      <th scope="row">{label}</th>
      <td>{formatMoney(cents)}</td>
    </tr>
  )
}

export function Summary() {
  const shows = useLiveQuery(allShows)
  const data = useLiveQuery(ledger)
  const [period, setPeriod] = useState<Scope['kind']>('all')
  const [showId, setShowId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [notice, setNotice] = useState('')

  if (!shows || !data) return null

  // Falls back to the newest show if none is picked or the pick was removed.
  const show = shows.find((candidate) => candidate.id === showId) ?? shows[0]
  const scope: Scope =
    period === 'show'
      ? { kind: 'show', showId: show?.id ?? 'none' }
      : period === 'dates'
        ? { kind: 'dates', from, to }
        : { kind: 'all' }
  const totals = summarize(data.transactions, data.expenses, scope)
  const expenses = data.expenses
    .filter((expense) => inScope(expense, scope))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
  const methods = PAYMENT_METHODS.filter((method) => totals.received[method] || totals.paid[method])

  return (
    <div className="inventory summary">
      {notice && <p className="hint" role="status">{notice}</p>}
      <Choices
        label="Period"
        options={PERIODS}
        value={period}
        onChange={(next) => {
          setPeriod(next)
          setNotice('')
        }}
      />
      {period === 'show' && show && (
        <Select
          label="Which show"
          value={show.id}
          options={shows.map((s) => ({ value: s.id, label: `${s.name} (${s.date})` }))}
          onChange={setShowId}
        />
      )}
      {period === 'show' && !show && <p className="hint">No shows yet. Add one below.</p>}
      {period === 'dates' && (
        <div className="row even">
          <Field label="From" type="date" value={from} onChange={setFrom} />
          <Field label="To" type="date" value={to} onChange={setTo} />
        </div>
      )}

      <table>
        <tbody>
          <Row label="Cash sales" cents={totals.salesRevenueCents} kind="sub" />
          <Row label="Trade value" cents={totals.tradeRevenueCents} kind="sub" />
          <Row label="Revenue" cents={totals.revenueCents} kind="total" />
          <Row label="Cost of goods sold" cents={totals.costOfGoodsCents} />
          <Row label="Gross profit" cents={totals.grossProfitCents} kind="total" />
          <Row label="Table fees" cents={totals.tableFeeCents} />
          <Row label="Other expenses" cents={totals.otherExpenseCents} />
          <Row label="Net profit" cents={totals.netProfitCents} kind="net" />
        </tbody>
      </table>

      {methods.length > 0 && (
        <>
          <h2>Money by payment method</h2>
          <table>
            <tbody>
              {methods.flatMap((method) => [
                totals.received[method] ? <Row key={`${method}-in`} label={`${method} received`} cents={totals.received[method]} /> : null,
                totals.paid[method] ? <Row key={`${method}-out`} label={`${method} paid in trades`} cents={totals.paid[method]} /> : null,
              ])}
            </tbody>
          </table>
        </>
      )}

      {expenses.length > 0 && (
        <>
          <h2>Expenses</h2>
          <ul className="items lines">
            {expenses.map((expense) => (
              <li key={expense.id}>
                <div>
                  <strong>{formatMoney(expense.amountCents)} · {expense.category === 'table_fee' ? 'Table fee' : 'Other'}</strong>
                  <small>{expense.date}{expense.description && ` · ${expense.description}`}</small>
                </div>
                <ConfirmButton label="Remove expense" onConfirm={() => removeExpense(expense.id)} />
              </li>
            ))}
          </ul>
        </>
      )}

      {period === 'show' && show && (
        <ConfirmButton key={show.id} label={`Remove show "${show.name}"`} onConfirm={() => removeShow(show.id)} />
      )}

      <h2>Add expense</h2>
      <ExpenseForm shows={shows} />

      <h2>Add show</h2>
      <ShowForm
        onAdded={(id, assigned) => {
          setPeriod('show')
          setShowId(id)
          setNotice(`Show added.${assigned ? ` Assigned ${assigned} earlier ${assigned === 1 ? 'record' : 'records'} from those dates.` : ''}`)
          window.scrollTo(0, 0)
        }}
      />
    </div>
  )
}
