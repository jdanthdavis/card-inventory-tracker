import { useLiveQuery } from 'dexie-react-hooks'
import { useLayoutEffect, useRef, useState } from 'react'
import { allItems } from '../db/items'
import { soldStock } from '../db/sales'
import { noFilters, searchItems, type Filters, type SortOrder } from '../domain/search'
import { stockOf } from '../domain/stock'
import { CONDITIONS, GRADERS, type Item } from '../domain/types'
import { Choices } from './Choices'
import { Field } from './Field'
import { ItemEditor } from './ItemEditor'
import { ItemSummary } from './ItemSummary'
import { Select } from './Select'

const TYPES = [
  { value: 'all', label: 'All' },
  { value: 'single', label: 'Singles' },
  { value: 'slab', label: 'Slabs' },
  { value: 'sealed', label: 'Sealed' },
] as const

const SORTS: { value: SortOrder; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'name', label: 'Name' },
  { value: 'price-high', label: 'Price: high to low' },
  { value: 'price-low', label: 'Price: low to high' },
]

// Rendering thousands of rows at once would make typing in search lag.
const PAGE = 100

const any = (label: string, values: readonly string[]) => [
  { value: '', label },
  ...values.map((value) => ({ value, label: value })),
]

export function Inventory() {
  const items = useLiveQuery(allItems)
  const sold = useLiveQuery(soldStock)
  const [showSoldOut, setShowSoldOut] = useState(false)
  const [filters, setFilters] = useState<Filters>(noFilters)
  const [limit, setLimit] = useState(PAGE)
  const [editing, setEditing] = useState<Item | null>(null)
  const scroll = useRef(0)

  // Returns to the same place in the list after editing.
  useLayoutEffect(() => {
    if (!editing) window.scrollTo(0, scroll.current)
    else window.scrollTo(0, 0)
  }, [editing])

  if (!items || !sold) return null
  if (editing) return <ItemEditor key={editing.id} item={editing} onDone={() => setEditing(null)} />

  const sets = [...new Set(items.map((item) => item.set).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  // A set can disappear after an edit; don't stay filtered on it.
  const active = filters.set && !sets.includes(filters.set) ? { ...filters, set: '' } : filters
  const visible = showSoldOut ? items : items.filter((item) => {
        const { onHand, oversold } = stockOf(item, sold)
        // Oversold items need attention, so they are never hidden.
        return onHand > 0 || oversold > 0
      })
  const found = searchItems(visible, active)
  const units = found.reduce((sum, item) => sum + stockOf(item, sold).onHand, 0)

  const change = (changes: Partial<Filters>) => {
    setFilters({ ...active, ...changes })
    setLimit(PAGE)
  }

  return (
    <div className="inventory">
      <Field
        label="Search name, set, number, cert or notes"
        type="search"
        value={active.query}
        onChange={(query) => change({ query })}
      />
      <Choices label="Filter by type" options={TYPES} value={active.type} onChange={(type) => change({ type, condition: '', grader: '' })} />
      <div className="row even">
        <Select label="Set" value={active.set} options={any('Any set', sets)} onChange={(set) => change({ set })} />
        <Select label="Sort" value={active.sort} options={SORTS} onChange={(sort) => change({ sort })} />
      </div>
      {active.type === 'single' && (
        <Select label="Condition" value={active.condition} options={any('Any condition', CONDITIONS) as { value: Filters['condition']; label: string }[]} onChange={(condition) => change({ condition })} />
      )}
      {active.type === 'slab' && (
        <Select label="Grader" value={active.grader} options={any('Any grader', GRADERS)} onChange={(grader) => change({ grader })} />
      )}

      <label className="check">
        <input type="checkbox" checked={showSoldOut} onChange={(event) => setShowSoldOut(event.target.checked)} />
        Show sold out
      </label>

      <div className="count">
        <span role="status">
          {found.length} {found.length === 1 ? 'entry' : 'entries'} · {units} {units === 1 ? 'unit' : 'units'}
        </span>
        <button type="button" onClick={() => change(noFilters)}>Clear filters</button>
      </div>

      {visible.length === 0 && <p className="hint">Nothing in stock.</p>}
      {visible.length > 0 && found.length === 0 && <p className="hint">Nothing matches.</p>}
      <ul className="items pick">
        {found.slice(0, limit).map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => {
                scroll.current = window.scrollY
                setEditing(item)
              }}
            >
              <ItemSummary item={item} stock={stockOf(item, sold)} />
            </button>
          </li>
        ))}
      </ul>
      {found.length > limit && (
        <button type="button" onClick={() => setLimit(limit + PAGE)}>Show more</button>
      )}
    </div>
  )
}
