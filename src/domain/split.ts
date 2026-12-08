export type SplitMethod = 'asking' | 'even'

export interface SplitLine {
  quantity: number
  /** Per unit. */
  askingPriceCents?: number
  /** A cost for the whole line, set by hand. */
  fixedCents?: number
}

export type SplitResult = { ok: true; shares: number[] } | { ok: false; message: string }

/**
 * Splits whole cents in proportion to the weights, using largest remainders so
 * the parts always add up to the total. Weights must not all be zero.
 */
export function allocate(totalCents: number, weights: number[]): number[] {
  // BigInt keeps total × weight exact however large the purchase is.
  const total = BigInt(totalCents)
  const sum = weights.reduce((acc, weight) => acc + BigInt(weight), 0n)
  const parts = weights.map((weight, index) => {
    const product = total * BigInt(weight)
    return { index, share: Number(product / sum), remainder: product % sum }
  })
  let leftover = totalCents - parts.reduce((acc, part) => acc + part.share, 0)
  // Ties go to the earlier line (sort is stable).
  for (const part of [...parts].sort((a, b) => Number(b.remainder - a.remainder))) {
    if (leftover === 0) break
    part.share += 1
    leftover -= 1
  }
  return parts.map((part) => part.share)
}

/** Each line's total cost. Fixed lines keep theirs; the rest share what's left. */
export function splitCost(totalCents: number, lines: SplitLine[], method: SplitMethod): SplitResult {
  if (lines.length === 0) return { ok: false, message: 'Add at least one item.' }
  const fixed = lines.reduce((acc, line) => acc + (line.fixedCents ?? 0), 0)
  const open = lines.filter((line) => line.fixedCents === undefined)
  if (fixed > totalCents) return { ok: false, message: 'The costs set by hand add up to more than you paid.' }
  if (open.length === 0) {
    if (fixed !== totalCents) return { ok: false, message: 'The costs set by hand must add up to the total paid.' }
    return { ok: true, shares: lines.map((line) => line.fixedCents!) }
  }
  // A missing price would silently give that line a $0 cost.
  if (method === 'asking' && open.some((line) => !line.askingPriceCents)) {
    return { ok: false, message: 'Give every item an asking price, set its cost by hand, or split evenly.' }
  }
  const weights = open.map((line) => (method === 'asking' ? line.askingPriceCents! * line.quantity : line.quantity))
  const shares = allocate(totalCents - fixed, weights)
  let next = 0
  return { ok: true, shares: lines.map((line) => line.fixedCents ?? shares[next++]!) }
}
