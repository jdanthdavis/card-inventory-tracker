import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { allItems } from '../db/items'
import { recordSale, SaleError, soldStock } from '../db/sales'
import { allShows } from '../db/shows'
import { today } from '../domain/date'
import { resolveShow } from '../domain/summary'
import { newId } from '../domain/id'
import { formatMoney, parseMoney } from '../domain/money'
import { askingTotal } from '../domain/sale'
import { PAYMENT_METHODS, type PaymentMethod } from '../domain/types'
import { Choices } from './Choices'
import { Field } from './Field'
import { History } from './History'
import { ShowSelect } from './ShowSelect'
import { cartLines, ItemPicker, toRequests, type CartLine } from './ItemPicker'

export function Sell() {
  const items = useLiveQuery(allItems)
  const sold = useLiveQuery(soldStock)
  const [cart, setCart] = useState<CartLine[]>([])
  /** Null means "not typed yet": show the asking total. */
  const [price, setPrice] = useState<string | null>(null)
  const [method, setMethod] = useState<PaymentMethod | ''>('')
  const [date, setDate] = useState('')
  /** Null means "match the sale date". */
  const [show, setShow] = useState<string | null>(null)
  const shows = useLiveQuery(allShows)
  const [notes, setNotes] = useState('')
  const [failure, setFailure] = useState('')
  const [done, setDone] = useState('')
  const [saving, setSaving] = useState(false)

  if (!items || !sold || !shows) return null

  const lines = cartLines(cart, items, sold)

  const asking = askingTotal(lines.map(({ item, quantity }) => ({ item, quantity: Number(quantity) || 0 })))
  const priceText = price ?? (asking === null || lines.length === 0 ? '' : (asking / 100).toFixed(2))

  function clear() {
    setCart([])
    setPrice(null)
    setMethod('')
    setDate('')
    setShow(null)
    setNotes('')
    setFailure('')
  }

  async function record() {
    if (saving) return
    const totalCents = parseMoney(priceText)
    if (totalCents === null) return setFailure('Enter the sale price (0 if free).')
    if (!method) return setFailure('Choose a payment method.')
    setSaving(true)
    try {
      await recordSale({
        id: newId(),
        createdAt: Date.now(),
        date: date || today(),
        showId: resolveShow(show, date || today(), shows!) || undefined,
        notes: notes.trim(),
        paymentMethod: method,
        totalCents,
        lines: toRequests(lines),
      })
      clear()
      setDone(`Sold for ${formatMoney(totalCents)} by ${method}`)
    } catch (error) {
      setFailure(error instanceof SaleError ? error.message : 'Could not record the sale. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="inventory sell">
      {done && <p className="saved" role="status">{done}</p>}

      <ItemPicker
        searchLabel="Find an item to sell"
        heading="This sale"
        items={items}
        sold={sold}
        cart={cart}
        onChange={(next) => {
          setCart(next)
          setDone('')
          setFailure('')
        }}
      />

      {lines.length > 0 && (
        <>
          <Field
            label="Sale price (total)"
            value={priceText}
            inputMode="decimal"
            placeholder="$"
            onFocus={(event) => event.target.select()}
            onChange={(value) => {
              setPrice(value)
              setFailure('')
            }}
          />
          <p className="hint">{asking === null ? 'Not every item has an asking price.' : `Asking total ${formatMoney(asking)}`}</p>
          <Choices
            label="Payment method"
            options={PAYMENT_METHODS.map((value) => ({ value, label: value }))}
            value={method}
            onChange={(value) => {
              setMethod(value as PaymentMethod)
              setFailure('')
            }}
          />
          <div className="row even">
            <Field label="Sale date" type="date" value={date || today()} onChange={setDate} />
            <Field label="Sale notes" value={notes} onChange={setNotes} />
          </div>
          <ShowSelect shows={shows} date={date || today()} value={show} onChange={setShow} />
          {failure && <p className="failure" role="alert">{failure}</p>}
          <div className="buttons">
            <button type="button" onClick={clear}>Cancel</button>
            <button type="button" className="primary" onClick={record} disabled={saving}>Record sale</button>
          </div>
        </>
      )}

      <History kind="sale" />
    </div>
  )
}
