import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Settings } from '../db/db'
import { addItem, deleteItem, DuplicateCertError, ItemSoldError } from '../db/items'
import { today } from '../domain/date'
import { draftToItem, emptyDraft, nextDraft, type DraftErrors, type ItemDraft } from '../domain/draft'
import { newId } from '../domain/id'
import type { Item } from '../domain/types'
import { ItemFields } from './ItemFields'

export function AddItemForm({ initial, onSaved }: { initial: Settings; onSaved: () => void }) {
  const [draft, setDraft] = useState<ItemDraft>({ ...emptyDraft, type: initial.lastType, set: initial.lastSet })
  const [errors, setErrors] = useState<DraftErrors>({})
  const [failure, setFailure] = useState('')
  const [lastSaved, setLastSaved] = useState<Item | null>(null)
  const [saving, setSaving] = useState(false)
  const nameInput = useRef<HTMLInputElement>(null)

  // Picks up the set and type from a bulk purchase, unless an entry is in progress.
  useEffect(() => {
    setDraft((current) => (current.name ? current : { ...current, type: initial.lastType, set: initial.lastSet }))
  }, [initial])

  const update = <K extends keyof ItemDraft>(key: K, value: ItemDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return // guards against a double tap adding the item twice
    setFailure('')
    const result = draftToItem(draft, { id: newId(), createdAt: Date.now(), today: today() })
    if (!result.ok) {
      setErrors(result.errors)
      return
    }
    setSaving(true)
    try {
      await addItem(result.item)
      onSaved()
      setLastSaved(result.item)
      setDraft(nextDraft(draft))
      setErrors({})
      nameInput.current?.focus()
    } catch (error) {
      setFailure(
        error instanceof DuplicateCertError ? error.message : 'Could not save. Your entry is still here; try again.',
      )
    } finally {
      setSaving(false)
    }
  }

  async function undo() {
    if (!lastSaved) return
    try {
      await deleteItem(lastSaved.id)
      setLastSaved(null)
      setFailure('')
    } catch (error) {
      setFailure(error instanceof ItemSoldError ? error.message : 'Could not undo. Try again.')
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <ItemFields draft={draft} errors={errors} update={update} nameRef={nameInput} withCostAndDate />

      <div className="actions">
        {failure && <p className="failure" role="alert">{failure}</p>}
        {Object.values(errors).some(Boolean) && <p className="failure" role="alert">Check the highlighted fields.</p>}
        {lastSaved && (
          <p className="saved" role="status">
            <span>Added {lastSaved.name}</span>
            <button type="button" onClick={undo}>Undo</button>
          </p>
        )}
        <button className="primary" type="submit" disabled={saving}>Add item</button>
      </div>
    </form>
  )
}
