import { useLiveQuery } from 'dexie-react-hooks'
import { recentItems } from '../db/items'
import { soldStock } from '../db/sales'
import { stockOf } from '../domain/stock'
import { ItemSummary } from './ItemSummary'

export function RecentItems() {
  const items = useLiveQuery(() => recentItems(), [], [])
  const sold = useLiveQuery(soldStock)
  if (!sold || items.length === 0) return null
  return (
    <section>
      <h2>Recently added</h2>
      <ul className="items">
        {items.map((item) => (
          <li key={item.id}>
            <ItemSummary item={item} stock={stockOf(item, sold)} />
          </li>
        ))}
      </ul>
    </section>
  )
}
