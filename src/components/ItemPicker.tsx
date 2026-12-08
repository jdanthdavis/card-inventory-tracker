import { useState } from 'react'
import type { OutRequest } from '../db/sales'
import { noFilters, searchItems } from '../domain/search'
import { stockOf, type Sold, type Stock } from '../domain/stock'
import type { Item } from '../domain/types'
import { Field } from './Field'
import { ItemSummary } from './ItemSummary'

const RESULTS = 8

export interface CartLine {
  itemId: string
  /** As typed. */
  quantity: string
}

export type PickedLine = CartLine & { item: Item; stock: Stock }

/** The cart with its items, dropping any deleted or sold out since. */
export function cartLines(cart: CartLine[], items: Item[], sold: Sold): PickedLine[] {
  return cart.flatMap((line) => {
    const item = items.find((candidate) => candidate.id === line.itemId)
    if (!item) return []
    const stock = stockOf(item, sold)
    return stock.onHand > 0 ? [{ ...line, item, stock }] : []
  })
}

export function toRequests(lines: CartLine[]): OutRequest[] {
  return lines.map(({ itemId, quantity }) => ({
    itemId,
    quantity: /^\d+$/.test(quantity) ? Number(quantity) : 0,
  }))
}

interface Props {
  searchLabel: string
  heading: string
  items: Item[]
  sold: Sold
  cart: CartLine[]
  onChange: (cart: CartLine[]) => void
}

/** Search your stock, tap to add, set quantities. */
export function ItemPicker({ searchLabel, heading, items, sold, cart, onChange }: Props) {
  const [query, setQuery] = useState('')
  const lines = cartLines(cart, items, sold)
  const kept = lines.map(({ itemId, quantity }) => ({ itemId, quantity }))
  const inCart = new Set(kept.map((line) => line.itemId))
  const available = items.filter((item) => !inCart.has(item.id) && stockOf(item, sold).onHand > 0)
  const results = query.trim() ? searchItems(available, { ...noFilters, query }) : []

  return (
    <>
      <Field label={searchLabel} type="search" value={query} onChange={setQuery} />
      {query.trim() && results.length === 0 && <p className="hint">Nothing in stock matches.</p>}
      <ul className="items pick">
        {results.slice(0, RESULTS).map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => {
                onChange([...kept, { itemId: item.id, quantity: '1' }])
                setQuery('')
              }}
            >
              <ItemSummary item={item} stock={stockOf(item, sold)} />
            </button>
          </li>
        ))}
      </ul>
      {results.length > RESULTS && <p className="hint">Type more to narrow {results.length} matches.</p>}

      {lines.length > 0 && (
        <>
          <h2>{heading}</h2>
          <ul className="items lines">
            {lines.map((line) => (
              <li key={line.itemId}>
                <div className="line-head">
                  <ItemSummary item={line.item} stock={line.stock} />
                </div>
                <div className="line-controls">
                  {line.stock.onHand > 1 && (
                    <Field
                      label={`Quantity of ${line.stock.onHand}`}
                      value={line.quantity}
                      inputMode="numeric"
                      onFocus={(event) => event.target.select()}
                      onChange={(quantity) =>
                        onChange(kept.map((c) => (c.itemId === line.itemId ? { ...c, quantity } : c)))
                      }
                    />
                  )}
                  <button
                    type="button"
                    aria-label={`Remove ${line.item.name}`}
                    onClick={() => onChange(kept.filter((c) => c.itemId !== line.itemId))}
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
