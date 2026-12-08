import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Settings } from '../db/db'
import { DuplicateCertError, ItemSoldError } from '../db/items'
import { deletePurchase, loadBulkDraft, saveBulkDraft, savePurchase } from '../db/purchases'
import { buildPurchase, emptyBulk, followLastUsed, splitBulk, type BulkLine, type BulkState } from '../domain/bulk'
import { today } from '../domain/date'
import { describeItem } from '../domain/describe'
import { draftToItem, nextDraft, type DraftErrors, type ItemDraft } from '../domain/draft'
import { newId } from '../domain/id'
import { formatMoney, parseMoney } from '../domain/money'
import { Choices } from './Choices'
import { Field } from './Field'
import { ItemFields } from './ItemFields'

const METHODS = [
  { value: 'asking', label: 'By asking price' },
  { value: 'even', label: 'Evenly' },
] as const

/** Validates a draft as a bulk line, where cost comes later from the split. */
function check(draft: ItemDraft) {
  return draftToItem(draft, { id: 'preview', createdAt: 0, today: today(), totalCostCents: 0 })
}

interface Props {
  initial: Settings
  onSaved: () => void
}

export function BulkPurchase({ initial, onSaved }: Props) {
  const [state, setState] = useState<BulkState>()
  const [errors, setErrors] = useState<DraftErrors>({})
  const [failure, setFailure] = useState('')
  const [saved, setSaved] = useState<{ id: string; count: number; restore: BulkState } | null>(null)
  const [saving, setSaving] = useState(false)
  const nameInput = useRef<HTMLInputElement>(null)
  const lastUsed = useRef({ type: initial.lastType, set: initial.lastSet })

  useEffect(() => {
    const start = (draft?: BulkState) => setState(followLastUsed(draft ?? emptyBulk(), lastUsed.current))
    loadBulkDraft().then(start, () => start())
  }, [])

  useEffect(() => {
    lastUsed.current = { type: initial.lastType, set: initial.lastSet }
    setState((current) => current && followLastUsed(current, lastUsed.current))
  }, [initial])

  useEffect(() => {
    if (state) saveBulkDraft(state).catch(() => setFailure('Could not save your progress on this device.'))
  }, [state])

  if (!state) return null

  const patch = (changes: Partial<BulkState>) => {
    setState((current) => current && { ...current, ...changes })
    setFailure('')
  }
  const update = <K extends keyof ItemDraft>(key: K, value: ItemDraft[K]) => {
    setState((current) => current && { ...current, entry: { ...current.entry, [key]: value } })
    setErrors((current) => ({ ...current, [key]: undefined }))
    setFailure('')
  }
  const patchLine = (id: string, changes: Partial<BulkLine>) =>
    patch({ lines: state.lines.map((line) => (line.id === id ? { ...line, ...changes } : line)) })

  function addLine(event: FormEvent) {
    event.preventDefault()
    const { entry, editingId, lines } = state!
    const result = check(entry)
    if (!result.ok) {
      setErrors(result.errors)
      return
    }
    patch({
      lines: editingId
        ? lines.map((line) => (line.id === editingId ? { ...line, draft: entry } : line))
        : [...lines, { id: newId(), draft: entry, fixedCost: '' }],
      entry: nextDraft(entry),
      editingId: null,
    })
    setErrors({})
    setSaved(null)
    nameInput.current?.focus()
  }

  function clearEntry() {
    patch({ entry: nextDraft(state!.entry), editingId: null })
    setErrors({})
  }

  function edit(line: BulkLine) {
    patch({ entry: line.draft, editingId: line.id })
    setErrors({})
    nameInput.current?.focus()
  }

  function remove(id: string) {
    const editing = state!.editingId === id
    patch({
      lines: state!.lines.filter((line) => line.id !== id),
      ...(editing && { entry: nextDraft(state!.entry), editingId: null }),
    })
  }

  async function save() {
    if (saving) return
    const result = buildPurchase(state!, { now: Date.now(), today: today(), newId })
    if (!result.ok) {
      setFailure(result.message)
      return
    }
    setSaving(true)
    try {
      await savePurchase(result.acquisition, result.items)
      setSaved({ id: result.acquisition.id, count: result.items.length, restore: state! })
      setState(emptyBulk(nextDraft(state!.entry)))
      setFailure('')
      onSaved()
    } catch (error) {
      setFailure(
        error instanceof DuplicateCertError ? error.message : 'Could not save. Your list is still here; try again.',
      )
    } finally {
      setSaving(false)
    }
  }

  async function undo() {
    if (!saved) return
    try {
      await deletePurchase(saved.id)
      setState(saved.restore)
      setSaved(null)
      setFailure('')
    } catch (error) {
      setFailure(error instanceof ItemSoldError ? error.message : 'Could not undo. Try again.')
    }
  }

  const split = splitBulk(state)
  const started = state.total !== '' || state.lines.length > 0 || state.entry.name !== ''

  return (
    <div className="bulk">
      {saved && (
        <p className="saved" role="status">
          <span>Saved {saved.count} {saved.count === 1 ? 'item' : 'items'}</span>
          <button type="button" onClick={undo} disabled={started}>Undo</button>
        </p>
      )}

      <div className="row even">
        <Field label="Total paid" value={state.total} inputMode="decimal" placeholder="$" onChange={(v) => patch({ total: v })} />
        <Field label="Purchase date" type="date" value={state.date || today()} onChange={(v) => patch({ date: v })} />
      </div>
      <Field label="Purchase notes" value={state.notes} onChange={(v) => patch({ notes: v })} />

      <h2>{state.editingId ? 'Edit item' : 'Next item'}</h2>
      <form onSubmit={addLine} noValidate>
        <ItemFields draft={state.entry} errors={errors} update={update} nameRef={nameInput} />
        <div className="buttons">
          <button type="button" onClick={clearEntry}>{state.editingId ? 'Cancel edit' : 'Clear'}</button>
          <button className="primary" type="submit">{state.editingId ? 'Update item' : 'Add to list'}</button>
        </div>
      </form>

      <h2>In this purchase ({state.lines.length})</h2>
      <Choices label="Split cost" options={METHODS} value={state.method} onChange={(method) => patch({ method })} />
      <ul className="items lines">
        {state.lines.map((line, index) => {
          const result = check(line.draft)
          const quantity = Number(line.draft.quantity)
          const share = split.ok ? split.shares[index]! : undefined
          const asking = parseMoney(line.draft.askingPrice)
          return (
            <li key={line.id}>
              <div>
                <strong>{quantity} × {line.draft.name}</strong>
                <small>{result.ok ? describeItem(result.item) : 'Needs fixing'}</small>
                <small>{asking === null ? 'No asking price' : `Asking ${formatMoney(asking)}`}</small>
              </div>
              <Field
                label={`Cost of ${quantity > 1 ? `all ${quantity}` : 'item'}`}
                value={line.fixedCost}
                inputMode="decimal"
                placeholder={share === undefined ? '—' : formatMoney(share)}
                onChange={(fixedCost) => patchLine(line.id, { fixedCost })}
              />
              <div className="buttons">
                <button type="button" onClick={() => edit(line)} aria-label={`Edit ${line.draft.name}`}>Edit</button>
                <button type="button" onClick={() => remove(line.id)} aria-label={`Remove ${line.draft.name}`}>Remove</button>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="hint">Gray amounts are calculated. Type over one to set it yourself.</p>

      <div className="actions">
        {failure && <p className="failure" role="alert">{failure}</p>}
        {!failure && !split.ok && started && <p className="hint">{split.message}</p>}
        <button className="primary" type="button" onClick={save} disabled={saving}>Save purchase</button>
      </div>
    </div>
  )
}
