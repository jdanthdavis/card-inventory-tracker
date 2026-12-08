import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { DuplicateCertError } from '../db/items'
import { recentTransactions, SaleError, voidTransaction } from '../db/sales'
import { formatMoney } from '../domain/money'
import type { Transaction } from '../domain/types'

const PAGE = 20

function title(record: Transaction): string {
  if (record.kind === 'sale') return `${formatMoney(record.cashInCents)} · ${record.paymentMethod}`
  const value = record.linesOut.reduce((sum, line) => sum + line.valueCents, 0)
  const cash = record.cashInCents
    ? ` · received ${formatMoney(record.cashInCents)} ${record.paymentMethod}`
    : record.cashOutCents
      ? ` · paid ${formatMoney(record.cashOutCents)} ${record.paymentMethod}`
      : ''
  return `Gave ${formatMoney(value)} in items${cash}`
}

export function History({ kind }: { kind: Transaction['kind'] }) {
  const [limit, setLimit] = useState(PAGE)
  const [confirming, setConfirming] = useState('')
  const [failure, setFailure] = useState('')
  // One extra tells us whether there is more to show.
  const records = useLiveQuery(() => recentTransactions(kind, limit + 1), [kind, limit], [])
  if (records.length === 0) return null

  async function onVoid(id: string) {
    setFailure('')
    if (confirming !== id) return setConfirming(id)
    setConfirming('')
    try {
      await voidTransaction(id)
    } catch (error) {
      if (error instanceof DuplicateCertError) setFailure(`Can't void: ${error.message}.`)
      else setFailure(error instanceof SaleError ? error.message : `Could not void the ${kind}.`)
    }
  }

  return (
    <section className="history">
      <h2>Recent {kind}s</h2>
      {failure && <p className="failure" role="alert">{failure}</p>}
      <ul className="items lines">
        {records.slice(0, limit).map((record) => (
          <li key={record.id} className={record.voidedAt === undefined ? undefined : 'voided'}>
            <div>
              <strong>{title(record)}</strong>
              <small>{record.date}{record.notes && ` · ${record.notes}`}</small>
              {record.linesOut.map((line) => (
                <small key={line.itemId}>
                  {kind === 'trade' && 'Out: '}{line.quantity} × {line.name} ({line.detail})
                </small>
              ))}
              {record.linesIn?.map((line) => (
                <small key={line.itemId}>
                  In: {line.quantity} × {line.name} ({line.detail}), cost {formatMoney(line.costCents)}
                </small>
              ))}
            </div>
            {record.voidedAt === undefined ? (
              <button type="button" className="danger" onClick={() => onVoid(record.id)}>
                {confirming !== record.id
                  ? `Void ${kind}`
                  : kind === 'trade'
                    ? 'Tap again: removes received items'
                    : 'Tap again to void'}
              </button>
            ) : (
              <small>Voided</small>
            )}
          </li>
        ))}
      </ul>
      {records.length > limit && <button type="button" onClick={() => setLimit(limit + PAGE)}>Show more</button>}
    </section>
  )
}
