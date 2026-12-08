import { useLiveQuery } from 'dexie-react-hooks'
import { useId, type Ref } from 'react'
import { knownSets } from '../db/items'
import { today } from '../domain/date'
import type { DraftErrors, ItemDraft } from '../domain/draft'
import { CONDITIONS, GRADERS } from '../domain/types'
import { Choices } from './Choices'
import { Field } from './Field'

const TYPES = [
  { value: 'single', label: 'Single' },
  { value: 'slab', label: 'Slab' },
  { value: 'sealed', label: 'Sealed' },
] as const

const VARIANTS = ['Holo', 'Reverse Holo', 'Non-Holo', '1st Edition', 'Shadowless', 'Full Art', 'Alt Art', 'Promo']

interface Props {
  draft: ItemDraft
  errors: DraftErrors
  update: <K extends keyof ItemDraft>(key: K, value: ItemDraft[K]) => void
  nameRef?: Ref<HTMLInputElement>
  /** Off for bulk lines, which get their cost and date from the purchase. */
  withCostAndDate?: boolean
  /** Locks type and quantity once any units have sold. */
  locked?: boolean
}

export function ItemFields({ draft, errors, update, nameRef, withCostAndDate, locked }: Props) {
  const sets = useLiveQuery(knownSets, [], [])
  const id = useId()
  const setsId = `${id}-sets`
  const variantsId = `${id}-variants`
  const isSealed = draft.type === 'sealed'

  return (
    <>
      <Choices label="Item type" disabled={locked} options={TYPES} value={draft.type} onChange={(value) => update('type', value)} />

      <Field label="Set" value={draft.set} onChange={(v) => update('set', v)} list={setsId} />
      <datalist id={setsId}>
        {sets.map((set) => (
          <option key={set} value={set} />
        ))}
      </datalist>

      <Field
        ref={nameRef}
        label={isSealed ? 'Product name' : 'Card name'}
        value={draft.name}
        error={errors.name}
        onChange={(v) => update('name', v)}
      />

      {!isSealed && (
        <Field label="Card number" value={draft.cardNumber} onChange={(v) => update('cardNumber', v)} />
      )}

      {draft.type === 'single' && (
        <>
          <Field label="Variant" value={draft.variant} onChange={(v) => update('variant', v)} list={variantsId} />
          <datalist id={variantsId}>
            {VARIANTS.map((variant) => (
              <option key={variant} value={variant} />
            ))}
          </datalist>
          <Choices
            label="Condition"
            options={CONDITIONS.map((value) => ({ value, label: value }))}
            value={draft.condition}
            onChange={(value) => update('condition', value)}
          />
        </>
      )}

      {draft.type === 'slab' && (
        <>
          <Choices
            label="Grader"
            options={GRADERS.map((value) => ({ value, label: value }))}
            value={draft.grader}
            onChange={(value) => update('grader', value)}
          />
          <div className="row">
            <Field label="Grade" value={draft.grade} error={errors.grade} inputMode="decimal" onChange={(v) => update('grade', v)} />
            <Field label="Cert number" value={draft.certNumber} onChange={(v) => update('certNumber', v)} />
          </div>
        </>
      )}

      <div className={withCostAndDate ? 'row three' : 'row'}>
        <Field label="Qty" disabled={locked} value={draft.quantity} error={errors.quantity} inputMode="numeric" onChange={(v) => update('quantity', v)} onFocus={(e) => e.target.select()} />
        {withCostAndDate && (
          <Field label="Cost each" value={draft.unitCost} error={errors.unitCost} inputMode="decimal" placeholder="$" onChange={(v) => update('unitCost', v)} />
        )}
        <Field label="Asking" value={draft.askingPrice} error={errors.askingPrice} inputMode="decimal" placeholder="$" onChange={(v) => update('askingPrice', v)} />
      </div>

      {withCostAndDate && (
        <Field label="Date acquired" type="date" value={draft.dateAcquired || today()} onChange={(v) => update('dateAcquired', v)} />
      )}
      <Field label="Notes" value={draft.notes} onChange={(v) => update('notes', v)} />
    </>
  )
}
