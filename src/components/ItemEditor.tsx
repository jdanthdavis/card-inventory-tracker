import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type FormEvent } from 'react'
import { deleteItem, DuplicateCertError, ItemSoldError, lockReason, purchaseContext, updateItem } from '../db/items'
import { today } from '../domain/date'
import { draftToItem, itemToDraft, type DraftErrors, type ItemDraft } from '../domain/draft'
import { formatMoney, parseMoney } from '../domain/money'
import type { Item } from '../domain/types'
import { Field } from './Field'
import { ItemFields } from './ItemFields'

export function ItemEditor({ item, onDone }: { item: Item; onDone: () => void }) {
  const [draft, setDraft] = useState(() => itemToDraft(item))
  const [cost, setCost] = useState(() => (item.totalCostCents / 100).toFixed(2))
  const [errors, setErrors] = useState<DraftErrors>({})
  const [costError, setCostError] = useState('')
  const [failure, setFailure] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const purchase = useLiveQuery(() => purchaseContext(item), [item.id])
  const reason = useLiveQuery(() => lockReason(item), [item.id])

  const update = <K extends keyof ItemDraft>(key: K, value: ItemDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
    setFailure('')
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
      onDone()
    } catch (error) {
      const known = error instanceof DuplicateCertError || error instanceof ItemSoldError
      setFailure(known ? error.message : 'Could not save the change. Try again.')
      setBusy(false)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const totalCostCents = parseMoney(cost)
    const result = draftToItem(draft, {
      id: item.id,
      createdAt: item.createdAt,
      today: today(),
      totalCostCents: totalCostCents ?? 0,
    })
    setErrors(result.ok ? {} : result.errors)
    setCostError(totalCostCents === null ? 'Enter a cost (0 if free)' : '')
    if (!result.ok || totalCostCents === null) {
      setFailure('Check the highlighted fields.')
      return
    }
    run(() => updateItem({ ...result.item, acquisitionId: item.acquisitionId }))
  }

  // Wait, so a locked item never shows as editable even for a moment.
  if (reason === undefined) return null
  const locked = reason !== ''

  const typedCost = parseMoney(cost)
  const itemsTotal = purchase && typedCost !== null ? purchase.othersCents + typedCost : null

  return (
    <form onSubmit={submit} noValidate>
      <h2>Edit item</h2>
      <ItemFields draft={draft} errors={errors} update={update} locked={locked} />
      <div className="row even">
        <Field
          label="Total cost (all units)"
          disabled={locked}
          value={cost}
          error={costError}
          inputMode="decimal"
          onChange={(value) => {
            setCost(value)
            setCostError('')
            setFailure('')
          }}
        />
        <Field label="Date acquired" type="date" value={draft.dateAcquired || today()} onChange={(v) => update('dateAcquired', v)} />
      </div>
      {purchase && itemsTotal !== null && (
        <p className={itemsTotal === purchase.paidCents ? 'hint' : 'failure'}>
          Part of a {formatMoney(purchase.paidCents)} bulk purchase.
          {itemsTotal !== purchase.paidCents && ` With this cost, its items add up to ${formatMoney(itemsTotal)}.`}
        </p>
      )}

      {locked ? (
        <p className="hint">Type, quantity and cost are locked, and this can't be deleted. {reason}</p>
      ) : (
        <button
          type="button"
          className="danger"
          disabled={busy}
          onClick={() => (confirming ? run(() => deleteItem(item.id)) : setConfirming(true))}
        >
          {confirming ? 'Tap again to delete for good' : 'Delete item'}
        </button>
      )}

      <div className="actions">
        {failure && <p className="failure" role="alert">{failure}</p>}
        <div className="buttons">
          <button type="button" onClick={onDone}>Cancel</button>
          <button className="primary" type="submit" disabled={busy}>Save changes</button>
        </div>
      </div>
    </form>
  )
}
