import { useState, type FormEvent } from 'react'
import { addExpense } from '../db/shows'
import { today } from '../domain/date'
import { newId } from '../domain/id'
import { formatMoney, parseMoney } from '../domain/money'
import { resolveShow } from '../domain/summary'
import type { ExpenseCategory, Show } from '../domain/types'
import { Choices } from './Choices'
import { Field } from './Field'
import { ShowSelect } from './ShowSelect'

const CATEGORIES = [
  { value: 'table_fee', label: 'Table fee' },
  { value: 'other', label: 'Other expense' },
] as const

export function ExpenseForm({ shows }: { shows: Show[] }) {
  const [category, setCategory] = useState<ExpenseCategory>('other')
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState('')
  const [show, setShow] = useState<string | null>(null)
  const [message, setMessage] = useState({ text: '', failed: false })
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    const amountCents = parseMoney(amount)
    if (!amountCents) return setMessage({ text: 'Enter an amount above 0.', failed: true })
    const day = date || today()
    setSaving(true)
    try {
      await addExpense({
        id: newId(),
        date: day,
        showId: resolveShow(show, day, shows) || undefined,
        category,
        amountCents,
        description: description.trim(),
        createdAt: Date.now(),
      })
      setAmount('')
      setDescription('')
      setMessage({ text: `Added ${formatMoney(amountCents)} expense`, failed: false })
    } catch {
      setMessage({ text: 'Could not save the expense. Try again.', failed: true })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <Choices label="Expense type" options={CATEGORIES} value={category} onChange={setCategory} />
      <div className="row even">
        <Field label="Amount" value={amount} inputMode="decimal" placeholder="$" onChange={setAmount} />
        <Field label="Expense date" type="date" value={date || today()} onChange={setDate} />
      </div>
      <Field label="Description" value={description} onChange={setDescription} />
      <ShowSelect shows={shows} date={date || today()} value={show} onChange={setShow} />
      {message.text && (
        <p className={message.failed ? 'failure' : 'hint'} role={message.failed ? 'alert' : 'status'}>{message.text}</p>
      )}
      <button type="submit" disabled={saving}>Add expense</button>
    </form>
  )
}
