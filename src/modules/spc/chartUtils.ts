/** Pure helpers for SPC chart axes and labels (no React). */

export interface NiceTicks {
  ticks: number[]
  /** Decimal places that show every tick exactly (derived from the step). */
  decimals: number
}

/** 1, 2, 2.5 or 5 × 10^k, whichever is the smallest ≥ raw. */
function niceStep(raw: number): number {
  const exp = Math.floor(Math.log10(raw))
  const base = 10 ** exp
  const f = raw / base
  const m = f <= 1 + 1e-9 ? 1 : f <= 2 + 1e-9 ? 2 : f <= 2.5 + 1e-9 ? 2.5 : f <= 5 + 1e-9 ? 5 : 10
  return m * base
}

function decimalsFor(step: number): number {
  for (let d = 0; d <= 12; d++) if (Math.abs(Math.round(step * 10 ** d) - step * 10 ** d) < 1e-6) return d
  return 12
}

/**
 * "Nice" round axis ticks covering [lo, hi] (the outer ticks may extend slightly beyond it).
 * Aims for about `target` ticks. Degenerate or non-finite input yields a single tick.
 */
export function niceTicks(lo: number, hi: number, target = 5, { integer = false }: { integer?: boolean } = {}): NiceTicks {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { ticks: [0], decimals: 0 }
  if (hi < lo) [lo, hi] = [hi, lo]
  if (hi === lo) {
    const d = Math.abs(lo) * 0.01 || 1
    lo -= d
    hi += d
  }
  let step = niceStep((hi - lo) / Math.max(1, target - 1))
  if (integer) step = Math.max(1, Math.round(step))
  const decimals = decimalsFor(step)
  const start = Math.floor(lo / step + 1e-9)
  const end = Math.ceil(hi / step - 1e-9)
  const ticks: number[] = []
  for (let i = start; i <= end; i++) ticks.push(Number((i * step).toFixed(decimals)))
  return { ticks, decimals }
}

/** Fixed-decimal tick label (locale grouping), e.g. 25.01, 25.02 rather than 25.0274. */
export function fmtTick(v: number, decimals: number): string {
  return v.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

/**
 * Greedy label rows: each label (centre x, width) goes in the lowest row where it does not overlap a label
 * already placed in that row. Returns the row index per input label, in input order.
 */
export function labelRows(labels: readonly { x: number; width: number }[], gap = 4): number[] {
  const order = labels.map((_, i) => i).sort((a, b) => labels[a].x - labels[b].x)
  const rows: { lo: number; hi: number }[][] = []
  const out = new Array<number>(labels.length).fill(0)
  for (const i of order) {
    const lo = labels[i].x - labels[i].width / 2 - gap / 2
    const hi = labels[i].x + labels[i].width / 2 + gap / 2
    let r = 0
    while (rows[r]?.some((p) => lo < p.hi && hi > p.lo)) r++
    if (!rows[r]) rows[r] = []
    rows[r].push({ lo, hi })
    out[i] = r
  }
  return out
}
