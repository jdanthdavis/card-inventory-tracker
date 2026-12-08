interface Props<T extends string> {
  label: string
  options: readonly { value: T; label: string }[]
  value: T | ''
  onChange: (value: T) => void
  disabled?: boolean
}

/** A row of big tap targets, quicker than a dropdown on a phone. */
export function Choices<T extends string>({ label, options, value, onChange, disabled }: Props<T>) {
  return (
    <div className="choices" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          disabled={disabled}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
