import type { Item } from './types'

/** One-line detail shown under an item's name. */
export function describeItem(item: Item): string {
  const parts: string[] = [item.set]
  if (item.type === 'single') parts.push(item.cardNumber && `#${item.cardNumber}`, item.variant, item.condition)
  if (item.type === 'slab') {
    parts.push(item.cardNumber && `#${item.cardNumber}`, `${item.grader} ${item.grade}`, item.certNumber && `cert ${item.certNumber}`)
  }
  if (item.type === 'sealed') parts.push('Sealed')
  return parts.filter(Boolean).join(' · ')
}
