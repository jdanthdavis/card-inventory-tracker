import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Settings } from '../db/db'
import { allItems, DuplicateCertError } from '../db/items'
import { SaleError, soldStock } from '../db/sales'
import { loadTradeDraft, recordTrade, saveTradeDraft } from '../db/trades'
import { allShows } from '../db/shows'
import { today } from '../domain/date'
import { resolveShow } from '../domain/summary'
import { describeItem } from '../domain/describe'
import { draftToItem, nextDraft, type DraftErrors, type ItemDraft } from '../domain/draft'
import { newId } from '../domain/id'
import { formatMoney, parseMoney } from '../domain/money'
import { askingTotal } from '../domain/sale'
import { buildTrade, emptyTrade, incomingCost, splitIncoming, type IncomingLine, type TradeState } from '../domain/trade'
import { PAYMENT_METHODS, type PaymentMethod } from '../domain/types'
import { Choices } from './Choices'
import { Field } from './Field'
import { History } from './History'
import { ItemFields } from './ItemFields'
import { ShowSelect } from './ShowSelect'
import { cartLines, ItemPicker, toRequests } from './ItemPicker'

const DIRECTIONS = [
  { value: 'none', label: 'No cash' },
  { value: 'receive', label: 'I receive' },
  { value: 'pay', label: 'I pay' },
] as const

/** Validates a draft as an incoming item, whose cost comes from the trade. */
function check(draft: ItemDraft) {
  return draftToItem(draft, { id: 'preview', createdAt: 0, today: today(), totalCostCents: 0 })
}

/** An untouched trade starts on whatever set and type were used last. */
function followLastUsed(state: TradeState, last: Pick<ItemDraft, 'type' | 'set'>): TradeState {
  const started = state.incoming.length > 0 || state.entry.name || state.out.length > 0
  return started ? state : { ...state, entry: { ...state.entry, ...last } }
}

export function Trade({ initial, onSaved }: { initial: Settings; onSaved: () => void }) {
  const items = useLiveQuery(allItems)
  const sold = useLiveQuery(soldStock)
  const shows = useLiveQuery(allShows)
  const [state, setState] = useState<TradeState>()
  const [errors, setErrors] = useState<DraftErrors>({})
  const [valueError, setValueError] = useState('')
  const [failure, setFailure] = useState('')
  const [done, setDone] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const nameInput = useRef<HTMLInputElement>(null)
  const lastUsed = useRef({ type: initial.lastType, set: initial.lastSet })

  useEffect(() => {
    const start = (draft?: TradeState) => setState(followLastUsed(draft ?? emptyTrade(), lastUsed.current))
    loadTradeDraft().then(start, () => start())
  }, [])

  useEffect(() => {
    lastUsed.current = { type: initial.lastType, set: initial.lastSet }
    setState((current) => current && followLastUsed(current, lastUsed.current))
  }, [initial])

  useEffect(() => {
    if (state) saveTradeDraft(state).catch(() => setFailure('Could not save your progress on this device.'))
  }, [state])

  if (!state || !items || !sold || !shows) return null

  const lines = cartLines(state.out, items, sold)
  const asking = askingTotal(lines.map(({ item, quantity }) => ({ item, quantity: Number(quantity) || 0 })))
  const valueText = state.valueOut ?? (asking === null || lines.length === 0 ? '' : (asking / 100).toFixed(2))

  // Live preview of what each incoming item will cost you.
  const valueOut = parseMoney(valueText)
  const cash = state.direction === 'none' ? 0 : (parseMoney(state.cash) ?? 0)
  const cost =
    valueOut === null
      ? null
      : incomingCost(valueOut, state.direction === 'receive' ? cash : 0, state.direction === 'pay' ? cash : 0)
  const shares =
    cost === null || cost < 0
      ? null
      : splitIncoming(
          cost,
          state.incoming.map((line) => ({
            quantity: Number(line.draft.quantity) || 0,
            marketValueCents: parseMoney(line.marketValue) ?? 0,
          })),
        )

  const patch = (changes: Partial<TradeState>) => {
    setState((current) => current && { ...current, ...changes })
    setConfirmClear(false)
    setFailure('')
    setDone('')
  }
  const update = <K extends keyof ItemDraft>(key: K, value: ItemDraft[K]) => {
    patch({ entry: { ...state.entry, [key]: value } })
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  function addIncoming(event: FormEvent) {
    event.preventDefault()
    const { entry, entryValue, editingId, incoming } = state!
    const result = check(entry)
    const badValue = parseMoney(entryValue) === null
    setErrors(result.ok ? {} : result.errors)
    setValueError(badValue ? 'Enter its market value' : '')
    if (!result.ok || badValue) return
    const line = { id: editingId ?? newId(), draft: entry, marketValue: entryValue }
    patch({
      incoming: editingId ? incoming.map((l) => (l.id === editingId ? line : l)) : [...incoming, line],
      entry: nextDraft(entry),
      entryValue: '',
      editingId: null,
    })
    nameInput.current?.focus()
  }

  function clearEntry() {
    patch({ entry: nextDraft(state!.entry), entryValue: '', editingId: null })
    setErrors({})
    setValueError('')
  }

  function edit(line: IncomingLine) {
    patch({ entry: line.draft, entryValue: line.marketValue, editingId: line.id })
    setErrors({})
    setValueError('')
    nameInput.current?.focus()
  }

  function reset() {
    setState(emptyTrade(nextDraft(state!.entry)))
    setConfirmClear(false)
    setErrors({})
    setValueError('')
    setFailure('')
  }

  async function record() {
    if (saving) return
    const now = Date.now()
    const current = { ...state!, out: lines.map(({ itemId, quantity }) => ({ itemId, quantity })) }
    const parts = buildTrade(current, valueText, { now, today: today(), newId })
    if (!parts.ok) return setFailure(parts.message)
    setSaving(true)
    try {
      const { ok: _, ...trade } = parts
      const showId = resolveShow(current.showId ?? null, parts.date, shows!) || undefined
      await recordTrade({ ...trade, showId, id: newId(), acquisitionId: newId(), createdAt: now, out: toRequests(current.out) })
      const count = parts.incoming.length
      reset()
      setDone(`Trade recorded. ${count} ${count === 1 ? 'item' : 'items'} added to inventory.`)
      onSaved()
    } catch (error) {
      const known = error instanceof SaleError || error instanceof DuplicateCertError
      setFailure(known ? error.message : 'Could not record the trade. It is still here; try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="inventory trade">
      {done && <p className="saved" role="status">{done}</p>}

      <h2>You give</h2>
      <ItemPicker
        searchLabel="Find an item to give"
        heading="Going out"
        items={items}
        sold={sold}
        cart={state.out}
        onChange={(out) => patch({ out })}
      />
      <Field
        label="Agreed value of what you give"
        value={valueText}
        inputMode="decimal"
        placeholder="$"
        onFocus={(event) => event.target.select()}
        onChange={(valueOut) => patch({ valueOut })}
      />
      <p className="hint">
        What you'd really have sold it for. It counts as revenue.
        {lines.length > 0 && asking !== null && ` Asking total ${formatMoney(asking)}.`}
      </p>

      <h2>Cash</h2>
      <Choices label="Cash direction" options={DIRECTIONS} value={state.direction} onChange={(direction) => patch({ direction })} />
      {state.direction !== 'none' && (
        <>
          <Field label="Cash amount" value={state.cash} inputMode="decimal" placeholder="$" onChange={(cash) => patch({ cash })} />
          <Choices
            label="Payment method"
            options={PAYMENT_METHODS.map((value) => ({ value, label: value }))}
            value={state.method}
            onChange={(method) => patch({ method: method as PaymentMethod })}
          />
        </>
      )}

      <h2>{state.editingId ? 'Edit incoming item' : 'You get'}</h2>
      <form onSubmit={addIncoming} noValidate>
        <ItemFields draft={state.entry} errors={errors} update={update} nameRef={nameInput} />
        <Field
          label="Market value each"
          value={state.entryValue}
          error={valueError}
          inputMode="decimal"
          placeholder="$"
          onChange={(entryValue) => {
            patch({ entryValue })
            setValueError('')
          }}
        />
        <div className="buttons">
          <button type="button" onClick={clearEntry}>{state.editingId ? 'Cancel edit' : 'Clear'}</button>
          <button className="primary" type="submit">{state.editingId ? 'Update item' : 'Add incoming'}</button>
        </div>
      </form>

      {state.incoming.length > 0 && (
        <ul className="items lines">
          {state.incoming.map((line, index) => {
            const result = check(line.draft)
            return (
              <li key={line.id}>
                <div>
                  <strong>{line.draft.quantity} × {line.draft.name}</strong>
                  <small>{result.ok ? describeItem(result.item) : 'Needs fixing'}</small>
                  <small>Market {formatMoney(parseMoney(line.marketValue) ?? 0)} each</small>
                  <small>Your cost {shares ? formatMoney(shares[index]!) : '—'}</small>
                </div>
                <div className="buttons">
                  <button type="button" onClick={() => edit(line)} aria-label={`Edit ${line.draft.name}`}>Edit</button>
                  <button
                    type="button"
                    aria-label={`Remove incoming ${line.draft.name}`}
                    onClick={() => {
                      patch({ incoming: state.incoming.filter((l) => l.id !== line.id) })
                      if (state.editingId === line.id) clearEntry()
                    }}
                  >
                    Remove
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <div className="row even">
        <Field label="Trade date" type="date" value={state.date || today()} onChange={(date) => patch({ date })} />
        <Field label="Trade notes" value={state.notes} onChange={(notes) => patch({ notes })} />
      </div>
      <ShowSelect shows={shows} date={state.date || today()} value={state.showId ?? null} onChange={(showId) => patch({ showId })} />
      {cost !== null && cost >= 0 && lines.length > 0 && (
        <p className="hint">Total cost of what you get: {formatMoney(cost)}</p>
      )}
      {failure && <p className="failure" role="alert">{failure}</p>}
      <div className="buttons">
        <button type="button" onClick={() => (confirmClear ? reset() : setConfirmClear(true))}>
          {confirmClear ? 'Tap again to clear' : 'Clear trade'}
        </button>
        <button type="button" className="primary" onClick={record} disabled={saving}>Record trade</button>
      </div>

      <History kind="trade" />
    </div>
  )
}
