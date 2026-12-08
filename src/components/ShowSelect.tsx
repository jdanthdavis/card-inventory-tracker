import { resolveShow } from '../domain/summary'
import type { Show } from '../domain/types'
import { Select } from './Select'

interface Props {
  shows: Show[]
  date: string
  /** Null means "match the date". */
  value: string | null
  onChange: (value: string) => void
}

export function ShowSelect({ shows, date, value, onChange }: Props) {
  // Nothing to choose until a show has been added.
  if (shows.length === 0) return null
  return (
    <Select
      label="Show"
      value={resolveShow(value, date, shows)}
      options={[
        { value: '', label: 'No show' },
        ...shows.map((show) => ({ value: show.id, label: `${show.name} (${show.date})` })),
      ]}
      onChange={onChange}
    />
  )
}
