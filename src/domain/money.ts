/**
 * Parses typed dollar amounts into whole cents.
 * Returns null for anything ambiguous, so a typo is never silently saved.
 */
export function parseMoney(input: string): number | null {
  const text = input.trim().replace(/^\$/, '')
  // Commas are only accepted as thousands separators: "12,50" is rejected.
  const match = /^(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d{0,2}))?$/.exec(text)
  if (!match) return null
  const [, whole = '', fraction = ''] = match
  if (whole === '' && fraction === '') return null
  const cents = Number(whole.replaceAll(',', '')) * 100 + Number(fraction.padEnd(2, '0'))
  return Number.isSafeInteger(cents) ? cents : null
}

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

export function formatMoney(cents: number): string {
  return usd.format(cents / 100)
}
