import { describeItem } from '../domain/describe'
import { formatMoney } from '../domain/money'
import type { Stock } from '../domain/stock'
import type { Item } from '../domain/types'

/** Name and details on the left, asking price, stock and cost on the right. */
export function ItemSummary({ item, stock }: { item: Item; stock: Stock }) {
  return (
    <>
      <div>
        <strong>{item.name}</strong>
        <small>{describeItem(item)}</small>
      </div>
      <div className="amounts">
        <strong>{item.askingPriceCents === undefined ? '—' : formatMoney(item.askingPriceCents)}</strong>
        <small className={stock.oversold ? 'failure' : undefined}>
          {stock.oversold
            ? `Oversold by ${stock.oversold}`
            : stock.onHand === 0
            ? 'Sold out'
            : `${stock.onHand} × cost ${formatMoney(Math.round(stock.costCents / stock.onHand))}`}
        </small>
      </div>
    </>
  )
}
