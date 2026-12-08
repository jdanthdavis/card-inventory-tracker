import { useState, type FormEvent } from 'react'
import { addShow } from '../db/shows'
import { today } from '../domain/date'
import { newId } from '../domain/id'
import { parseMoney } from '../domain/money'
import { Field } from './Field'

export function ShowForm({ onAdded }: { onAdded: (showId: string, assigned: number) => void }) {
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [fee, setFee] = useState('')
  const [failure, setFailure] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    const first = date || today()
    const last = endDate || first
    const feeCents = fee.trim() ? parseMoney(fee) : 0
    if (!name.trim()) return setFailure('Name the show.')
    if (last < first) return setFailure('The last day is before the first day.')
    if (feeCents === null) return setFailure('Enter the table fee as an amount, or leave it blank.')

    const id = newId()
    const createdAt = Date.now()
    setSaving(true)
    try {
      const assigned = await addShow(
        { id, name: name.trim(), date: first, endDate: last, createdAt },
        feeCents
          ? { id: newId(), date: first, category: 'table_fee', amountCents: feeCents, description: '', createdAt }
          : undefined,
      )
      setName('')
      setDate('')
      setEndDate('')
      setFee('')
      setFailure('')
      onAdded(id, assigned)
    } catch {
      setFailure('Could not save the show. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <Field label="Show name" value={name} onChange={setName} />
      <div className="row even">
        <Field label="First day" type="date" value={date || today()} onChange={setDate} />
        <Field label="Last day" type="date" value={endDate || date || today()} onChange={setEndDate} />
      </div>
      <Field label="Table fee (optional)" value={fee} inputMode="decimal" placeholder="$" onChange={setFee} />
      {failure && <p className="failure" role="alert">{failure}</p>}
      <button type="submit" disabled={saving}>Add show</button>
    </form>
  )
}
