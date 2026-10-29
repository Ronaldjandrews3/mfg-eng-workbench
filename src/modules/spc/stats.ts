/**
 * Pure SPC & capability statistics. No React, no DOM — everything here is unit-tested in stats.test.ts.
 *
 * Conventions
 * - Point indices returned by run rules are 0-based; the UI shows them 1-based.
 * - Any quantity that cannot be computed (σ = 0, missing spec limit, too little data) is `null`,
 *   never NaN or Infinity, so the UI can render it as an em dash.
 */
import type { Tone } from '../../components/ui'

// ---------------------------------------------------------------------------
// Constants table
// ---------------------------------------------------------------------------

export interface SpcConstants {
  A2: number
  A3: number
  B3: number
  B4: number
  c4: number
  d2: number
  D3: number
  D4: number
}

/**
 * Standard control-chart constants (ASTM STP 15D / Montgomery Appendix VI) for subgroup size n = 2..10.
 * For n = 1 (individuals) the moving range of span 2 behaves like a subgroup of 2: d2 = 1.128, D3 = 0, D4 = 3.267.
 */
export const SPC_CONSTANTS: Readonly<Record<number, SpcConstants>> = {
  2: { A2: 1.88, A3: 2.659, B3: 0, B4: 3.267, c4: 0.7979, d2: 1.128, D3: 0, D4: 3.267 },
  3: { A2: 1.023, A3: 1.954, B3: 0, B4: 2.568, c4: 0.8862, d2: 1.693, D3: 0, D4: 2.574 },
  4: { A2: 0.729, A3: 1.628, B3: 0, B4: 2.266, c4: 0.9213, d2: 2.059, D3: 0, D4: 2.282 },
  5: { A2: 0.577, A3: 1.427, B3: 0, B4: 2.089, c4: 0.94, d2: 2.326, D3: 0, D4: 2.114 },
  6: { A2: 0.483, A3: 1.287, B3: 0.03, B4: 1.97, c4: 0.9515, d2: 2.534, D3: 0, D4: 2.004 },
  7: { A2: 0.419, A3: 1.182, B3: 0.118, B4: 1.882, c4: 0.9594, d2: 2.704, D3: 0.076, D4: 1.924 },
  8: { A2: 0.373, A3: 1.099, B3: 0.185, B4: 1.815, c4: 0.965, d2: 2.847, D3: 0.136, D4: 1.864 },
  9: { A2: 0.337, A3: 1.032, B3: 0.239, B4: 1.761, c4: 0.9693, d2: 2.97, D3: 0.184, D4: 1.816 },
  10: { A2: 0.308, A3: 0.975, B3: 0.284, B4: 1.716, c4: 0.9727, d2: 3.078, D3: 0.223, D4: 1.777 },
}

/** Moving-range (span 2) constants used for the I-MR chart. */
export const MR_D2 = 1.128
export const MR_D3 = 0
export const MR_D4 = 3.267

export const MIN_N = 1
export const MAX_N = 10

export function constantsFor(n: number): SpcConstants | null {
  return SPC_CONSTANTS[n] ?? null
}

// ---------------------------------------------------------------------------
// Small numeric helpers
// ---------------------------------------------------------------------------

/** Return x when finite, otherwise null. */
export function finiteOrNull(x: number): number | null {
  return Number.isFinite(x) ? x : null
}

export function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null
  let s = 0
  for (const v of values) s += v
  return s / values.length
}

/** Sample standard deviation (n − 1 denominator). Null for fewer than two values. */
export function sampleStdDev(values: readonly number[]): number | null {
  if (values.length < 2) return null
  const m = mean(values) as number
  let ss = 0
  for (const v of values) ss += (v - m) ** 2
  return Math.sqrt(ss / (values.length - 1))
}

/**
 * Min and max by a plain loop. Never use Math.min(...values) / Math.max(...values) here: spreading a large
 * paste (> ~100k values) into call arguments throws "RangeError: Maximum call stack size exceeded".
 * Null for an empty array.
 */
export function minMax(values: readonly number[]): { min: number; max: number } | null {
  if (values.length === 0) return null
  let min = values[0]
  let max = values[0]
  for (let i = 1; i < values.length; i++) {
    const v = values[i]
    if (v < min) min = v
    if (v > max) max = v
  }
  return { min, max }
}

export function range(values: readonly number[]): number {
  const mm = minMax(values)
  return mm ? mm.max - mm.min : 0
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/

export interface ParsedValues {
  values: number[]
  /** Tokens that were not plain decimal numbers (e.g. "abc", "1,2.3x", "NaN"). */
  invalid: string[]
  /**
   * Ambiguous-comma warnings for the user (thousands separators such as "1,234.5", or decimal commas such
   * as "10,25"). Commas are always read as separators — the parser never guesses — so these explain how the
   * text was split and how to fix it.
   */
  warnings: string[]
}

/** "1,234", "25,012", "-1,234,567.89": digits grouped in threes after a comma, as in a thousands separator. */
const THOUSANDS = /^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/
/** "10,25", "0,5": a single comma between digits with no point anywhere — the European decimal comma. */
const DECIMAL_COMMA = /^[+-]?\d+,\d+$/

const quoteList = (xs: string[], max = 5) => xs.slice(0, max).map((x) => `"${x}"`).join(', ') + (xs.length > max ? ', …' : '')

/**
 * Parse pasted measurement text. Tokens may be separated by newlines, commas, semicolons, tabs or spaces.
 * Blank tokens are ignored. Only plain decimal / scientific notation is accepted, so "0x10", "Infinity"
 * and "NaN" are reported as invalid rather than silently becoming odd numbers.
 *
 * Commas are separators ("1.2,1.3,1.4" → three values). Text that looks like it uses commas as thousands
 * separators or as decimal marks is still split on the comma, but a warning is returned so the UI can say so.
 */
export function parseValues(text: string): ParsedValues {
  const values: number[] = []
  const invalid: string[] = []
  const warnings: string[] = []
  for (const token of text.split(/[\s,;]+/)) {
    if (token === '') continue
    if (NUMERIC.test(token)) values.push(Number(token))
    else invalid.push(token)
  }

  // Ambiguity checks run on the chunks between whitespace/semicolons, i.e. before splitting on commas.
  const chunks = text.split(/[\s;]+/).filter((c) => c.includes(','))
  const thousands = chunks.filter((c) => THOUSANDS.test(c))
  if (thousands.length > 0) {
    warnings.push(
      `${quoteList(thousands)} look${thousands.length === 1 ? 's' : ''} like ${thousands.length === 1 ? 'a number' : 'numbers'} with thousands separators, ` +
        `but commas separate values, so ${thousands.length === 1 ? 'it was' : 'they were'} split (e.g. "${thousands[0]}" → ${thousands[0].split(',').join(' and ')}). ` +
        'Remove the thousands separators, or use spaces or new lines between values.',
    )
  }
  if (!text.includes('.')) {
    const decimalComma = chunks.filter((c) => DECIMAL_COMMA.test(c) && !THOUSANDS.test(c))
    if (decimalComma.length >= 2) {
      const [a, b] = decimalComma[0].split(',')
      warnings.push(
        `${quoteList(decimalComma)} look like decimal commas, but commas separate values, so each was split in two (e.g. "${decimalComma[0]}" → ${a} and ${b}). ` +
          `Use a point as the decimal mark (${a}.${b}).`,
      )
    }
  }
  return { values, invalid, warnings }
}

export interface Subgrouped {
  subgroups: number[][]
  /** Values in an incomplete final subgroup. They are dropped from the analysis and reported to the user. */
  dropped: number[]
}

/**
 * Split values, in order, into consecutive subgroups of size n.
 * Decision: an incomplete final subgroup is DROPPED (not analysed) and returned in `dropped` so the UI can say so —
 * a short subgroup would bias R̄ low and make the X̄ limits wrong for that point.
 */
export function toSubgroups(values: readonly number[], n: number): Subgrouped {
  const size = Math.max(1, Math.floor(n))
  const full = Math.floor(values.length / size)
  const subgroups: number[][] = []
  for (let i = 0; i < full; i++) subgroups.push(values.slice(i * size, (i + 1) * size))
  return { subgroups, dropped: values.slice(full * size) }
}

/** Parse a spec-limit text field: '' → null (not set), otherwise a finite number or NaN when junk. */
export function parseSpecField(text: string): number | null {
  const t = text.trim()
  if (t === '') return null
  return NUMERIC.test(t) ? Number(t) : NaN
}

export interface SpecInput {
  lsl: string
  usl: string
  target: string
}

export interface Spec {
  lsl: number | null
  usl: number | null
  target: number | null
}

export interface SpecValidation {
  spec: Spec
  /** Blocking problems — capability is not computed while any exist. */
  errors: string[]
}

export function validateSpec(input: SpecInput): SpecValidation {
  const errors: string[] = []
  const lsl = parseSpecField(input.lsl)
  const usl = parseSpecField(input.usl)
  const target = parseSpecField(input.target)
  if (lsl !== null && Number.isNaN(lsl)) errors.push('LSL is not a number.')
  if (usl !== null && Number.isNaN(usl)) errors.push('USL is not a number.')
  if (target !== null && Number.isNaN(target)) errors.push('Target is not a number.')
  const okLsl = lsl !== null && !Number.isNaN(lsl) ? lsl : null
  const okUsl = usl !== null && !Number.isNaN(usl) ? usl : null
  const okTarget = target !== null && !Number.isNaN(target) ? target : null
  if (lsl === null && usl === null) errors.push('Enter at least one specification limit (LSL or USL) to compute capability.')
  if (okLsl !== null && okUsl !== null && okLsl >= okUsl) errors.push('LSL must be less than USL.')
  if (okTarget !== null && ((okLsl !== null && okTarget < okLsl) || (okUsl !== null && okTarget > okUsl))) {
    errors.push('Target must lie between LSL and USL.')
  }
  return { spec: { lsl: okLsl, usl: okUsl, target: okTarget }, errors }
}

// ---------------------------------------------------------------------------
// Control charts
// ---------------------------------------------------------------------------

export interface ChartSeries {
  label: string
  /** One plotted value per point; null where undefined (the first moving range). */
  values: (number | null)[]
  cl: number
  ucl: number
  lcl: number
}

export interface ControlChart {
  kind: 'xbar-r' | 'i-mr'
  n: number
  /** X̄ chart (n ≥ 2) or Individuals chart (n = 1). */
  location: ChartSeries & { values: number[]; /** σ of the plotted statistic, for zone rules. */ sigma: number }
  /** R chart (n ≥ 2) or Moving-Range chart (n = 1). */
  dispersion: ChartSeries
  /** Within-subgroup σ estimate: R̄/d2 or MR̄/1.128. */
  sigmaWithin: number
  subgroups: number[][]
}

/** X̄-R chart. Needs n in 2..10 and at least two subgroups. Hand-verified example in stats.test.ts. */
export function xbarRChart(subgroups: readonly number[][], n: number): ControlChart | null {
  const k = constantsFor(n)
  if (!k || subgroups.length < 2 || subgroups.some((s) => s.length !== n)) return null
  const means = subgroups.map((s) => mean(s) as number)
  const ranges = subgroups.map((s) => range(s))
  const xbarbar = mean(means) as number
  const rbar = mean(ranges) as number
  const sigmaWithin = rbar / k.d2
  return {
    kind: 'xbar-r',
    n,
    location: { label: 'X̄', values: means, cl: xbarbar, ucl: xbarbar + k.A2 * rbar, lcl: xbarbar - k.A2 * rbar, sigma: (k.A2 * rbar) / 3 },
    dispersion: { label: 'R', values: ranges, cl: rbar, ucl: k.D4 * rbar, lcl: k.D3 * rbar },
    sigmaWithin,
    subgroups: subgroups.map((s) => [...s]),
  }
}

/** Individuals & Moving Range (span 2) chart. Needs at least two values. */
export function imrChart(values: readonly number[]): ControlChart | null {
  if (values.length < 2) return null
  const mrs: (number | null)[] = values.map((v, i) => (i === 0 ? null : Math.abs(v - values[i - 1])))
  const mrbar = mean(mrs.filter((m): m is number => m !== null)) as number
  const xbar = mean(values) as number
  const sigmaWithin = mrbar / MR_D2
  return {
    kind: 'i-mr',
    n: 1,
    location: { label: 'I', values: [...values], cl: xbar, ucl: xbar + 3 * sigmaWithin, lcl: xbar - 3 * sigmaWithin, sigma: sigmaWithin },
    dispersion: { label: 'MR', values: mrs, cl: mrbar, ucl: MR_D4 * mrbar, lcl: MR_D3 * mrbar },
    sigmaWithin,
    subgroups: values.map((v) => [v]),
  }
}

export function controlChart(values: readonly number[], n: number): ControlChart | null {
  if (n === 1) return imrChart(values)
  return xbarRChart(toSubgroups(values, n).subgroups, n)
}

/** Indices of points strictly outside [lcl, ucl]; null values are skipped. */
export function beyondLimits(series: ChartSeries): number[] {
  const out: number[] = []
  series.values.forEach((v, i) => {
    if (v !== null && (v > series.ucl || v < series.lcl)) out.push(i)
  })
  return out
}

// ---------------------------------------------------------------------------
// Run rules (Western Electric / Nelson subset)
// ---------------------------------------------------------------------------

export type RuleId = 1 | 2 | 3 | 5

export interface RuleResult {
  rule: RuleId
  title: string
  /** 0-based indices of the points that complete the pattern (Minitab convention: flag the last point). */
  indices: number[]
}

export const RULE_TITLES: Record<RuleId, string> = {
  1: 'One point beyond 3σ from the centre line',
  2: 'Nine points in a row on the same side of the centre line',
  3: 'Six points in a row steadily increasing or decreasing',
  5: 'Two of three points beyond 2σ on the same side',
}

/**
 * Evaluate rules 1, 2, 3 and 5 on a location chart (X̄ or I).
 * - Rule 1: |x − CL| > 3σ.
 * - Rule 2: 9 consecutive points strictly above (or strictly below) CL; a point exactly on CL breaks the run.
 *   Every point that ends a run of ≥ 9 is flagged.
 * - Rule 3: 6 consecutive points (5 steps) each strictly greater (or strictly smaller) than the previous; ties break it.
 * - Rule 5: 2 of 3 consecutive points more than 2σ from CL on the same side; the flagged point is the last point of the
 *   window and must itself be beyond 2σ.
 * With σ ≤ 0 (no variation) the zone rules (1, 5) cannot be evaluated and return no violations.
 */
export function runRules(values: readonly number[], cl: number, sigma: number): RuleResult[] {
  const zonesOk = Number.isFinite(sigma) && sigma > 0
  const r1: number[] = []
  const r2: number[] = []
  const r3: number[] = []
  const r5: number[] = []

  let side = 0
  let sideRun = 0
  let dir = 0
  let dirRun = 1 // number of points in the current monotonic run

  values.forEach((x, i) => {
    // Rule 1
    if (zonesOk && Math.abs(x - cl) > 3 * sigma) r1.push(i)

    // Rule 2
    const s = x > cl ? 1 : x < cl ? -1 : 0
    if (s !== 0 && s === side) sideRun++
    else {
      side = s
      sideRun = s === 0 ? 0 : 1
    }
    if (sideRun >= 9) r2.push(i)

    // Rule 3
    if (i > 0) {
      const d = x > values[i - 1] ? 1 : x < values[i - 1] ? -1 : 0
      if (d !== 0 && d === dir) dirRun++
      else {
        dir = d
        dirRun = d === 0 ? 1 : 2
      }
      if (dirRun >= 6) r3.push(i)
    }

    // Rule 5
    if (zonesOk && i >= 1) {
      const z = (v: number) => (v - cl) / sigma
      const zi = z(x)
      if (Math.abs(zi) > 2) {
        const sgn = Math.sign(zi)
        const window = values.slice(Math.max(0, i - 2), i + 1)
        const count = window.filter((v) => Math.sign(z(v)) === sgn && Math.abs(z(v)) > 2).length
        if (count >= 2) r5.push(i)
      }
    }
  })

  return [
    { rule: 1, title: RULE_TITLES[1], indices: r1 },
    { rule: 2, title: RULE_TITLES[2], indices: r2 },
    { rule: 3, title: RULE_TITLES[3], indices: r3 },
    { rule: 5, title: RULE_TITLES[5], indices: r5 },
  ]
}

/** Sorted distinct indices flagged by any rule. */
export function flaggedIndices(results: readonly RuleResult[]): number[] {
  return [...new Set(results.flatMap((r) => r.indices))].sort((a, b) => a - b)
}

// ---------------------------------------------------------------------------
// Normal distribution
// ---------------------------------------------------------------------------

/**
 * Complementary error function, Chebyshev approximation (Numerical Recipes `erfcc`).
 * Fractional (relative) error < 1.2e-7 everywhere, so far-tail probabilities used for PPM stay accurate.
 */
export function erfc(x: number): number {
  const z = Math.abs(x)
  const t = 1 / (1 + 0.5 * z)
  const ans =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    )
  return x >= 0 ? ans : 2 - ans
}

/** Standard normal CDF Φ(z). */
export function normalCdf(z: number): number {
  if (z === Infinity) return 1
  if (z === -Infinity) return 0
  return 0.5 * erfc(-z / Math.SQRT2)
}

export function normalPdf(x: number, mu = 0, sigma = 1): number {
  const z = (x - mu) / sigma
  return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI))
}

// ---------------------------------------------------------------------------
// Capability
// ---------------------------------------------------------------------------

export interface Capability {
  count: number
  mean: number | null
  sigmaWithin: number | null
  sigmaOverall: number | null
  cp: number | null
  cpu: number | null
  cpl: number | null
  cpk: number | null
  pp: number | null
  ppu: number | null
  ppl: number | null
  ppk: number | null
  /** Expected PPM outside spec from N(mean, σ overall) — both tails, whichever limits exist. */
  ppmOverall: number | null
  /** Expected PPM outside spec from N(mean, σ within). */
  ppmWithin: number | null
  /** Observed PPM outside spec in the sample. */
  ppmObserved: number | null
}

function ratio(num: number, den: number | null): number | null {
  if (den === null || !(den > 0)) return null
  return finiteOrNull(num / den)
}

/** Expected fraction outside [lsl, usl] for N(mu, sigma), in PPM. */
export function expectedPpm(mu: number, sigma: number | null, spec: Spec): number | null {
  if (sigma === null || !(sigma > 0) || (spec.lsl === null && spec.usl === null)) return null
  let p = 0
  if (spec.lsl !== null) p += normalCdf((spec.lsl - mu) / sigma)
  if (spec.usl !== null) p += 1 - normalCdf((spec.usl - mu) / sigma)
  return finiteOrNull(p * 1e6)
}

/**
 * Cp/Cpk use σ within (R̄/d2 or MR̄/1.128); Pp/Ppk use the overall sample std dev (n − 1).
 * One-sided specs: Cp and Pp need both limits and are null; Cpk/Ppk come from the side that is given.
 */
export function capability(values: readonly number[], sigmaWithin: number | null, spec: Spec): Capability {
  const mu = mean(values)
  const so = sampleStdDev(values)
  const sw = sigmaWithin !== null && Number.isFinite(sigmaWithin) ? sigmaWithin : null
  const both = spec.lsl !== null && spec.usl !== null
  const tol = both ? (spec.usl as number) - (spec.lsl as number) : 0

  const cp = both ? ratio(tol, sw === null ? null : 6 * sw) : null
  const pp = both ? ratio(tol, so === null ? null : 6 * so) : null
  const cpu = mu !== null && spec.usl !== null ? ratio(spec.usl - mu, sw === null ? null : 3 * sw) : null
  const cpl = mu !== null && spec.lsl !== null ? ratio(mu - spec.lsl, sw === null ? null : 3 * sw) : null
  const ppu = mu !== null && spec.usl !== null ? ratio(spec.usl - mu, so === null ? null : 3 * so) : null
  const ppl = mu !== null && spec.lsl !== null ? ratio(mu - spec.lsl, so === null ? null : 3 * so) : null
  const minOf = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b))

  let ppmObserved: number | null = null
  if (values.length > 0 && (spec.lsl !== null || spec.usl !== null)) {
    const out = values.filter((v) => (spec.lsl !== null && v < spec.lsl) || (spec.usl !== null && v > spec.usl)).length
    ppmObserved = (out / values.length) * 1e6
  }

  return {
    count: values.length,
    mean: mu,
    sigmaWithin: sw,
    sigmaOverall: so,
    cp,
    cpu,
    cpl,
    cpk: minOf(cpu, cpl),
    pp,
    ppu,
    ppl,
    ppk: minOf(ppu, ppl),
    ppmOverall: mu === null ? null : expectedPpm(mu, so, spec),
    ppmWithin: mu === null ? null : expectedPpm(mu, sw, spec),
    ppmObserved,
  }
}

/** Capability index for display: always two decimals (1.30, not 1.3); em dash when unavailable. */
export function fmtIndex(x: number | null): string {
  return x === null || !Number.isFinite(x) ? '—' : x.toFixed(2)
}

/** Cpk ≥ 1.33 good, 1.00–1.33 warn, < 1.00 bad; neutral when unknown. */
export function cpkTone(cpk: number | null): Tone {
  if (cpk === null || !Number.isFinite(cpk)) return 'neutral'
  if (cpk >= 1.33) return 'good'
  if (cpk >= 1) return 'warn'
  return 'bad'
}

// ---------------------------------------------------------------------------
// Histogram
// ---------------------------------------------------------------------------

export interface HistogramBin {
  x0: number
  x1: number
  count: number
  /** Expected count in this bin under N(mean, σ overall), for the overlay curve. */
  expected: number | null
}

export interface Histogram {
  bins: HistogramBin[]
  binWidth: number
  /** x-axis range: the bins plus any spec limits, so LSL/USL are always visible. */
  domainMin: number
  domainMax: number
  /** Normal overlay N(mean, σ overall) scaled to counts (N · binWidth · pdf), sampled across the domain. Empty when σ = 0. */
  curve: { x: number; y: number }[]
}

/** Bins span the data (Sturges' rule, bounded 5..30); the domain is widened to include the spec limits. */
export function histogram(values: readonly number[], spec: Spec, binCount?: number): Histogram | null {
  if (values.length === 0) return null
  const { min: dataMin, max: dataMax } = minMax(values) as { min: number; max: number }
  let k = Math.max(1, Math.floor(binCount ?? Math.min(30, Math.max(5, Math.ceil(Math.log2(values.length) + 1)))))
  let width = (dataMax - dataMin) / k
  let start = dataMin
  if (!(width > 0)) {
    // All values identical: one bin centred on the value.
    k = 1
    width = dataMin !== 0 ? Math.abs(dataMin) * 0.01 : 1
    start = dataMin - width / 2
  }
  const bins: HistogramBin[] = []
  for (let i = 0; i < k; i++) bins.push({ x0: start + i * width, x1: start + (i + 1) * width, count: 0, expected: null })
  for (const v of values) {
    const idx = Math.min(k - 1, Math.max(0, Math.floor((v - start) / width)))
    bins[idx].count++
  }
  const mu = mean(values) as number
  const so = sampleStdDev(values)
  if (so !== null && so > 0) {
    for (const b of bins) b.expected = values.length * (normalCdf((b.x1 - mu) / so) - normalCdf((b.x0 - mu) / so))
  }
  const end = start + k * width
  const lo = Math.min(start, spec.lsl ?? start)
  const hi = Math.max(end, spec.usl ?? end)
  const pad = (hi - lo) * 0.04
  const domainMin = lo - pad
  const domainMax = hi + pad
  const curve: { x: number; y: number }[] = []
  if (so !== null && so > 0) {
    const steps = 80
    for (let i = 0; i <= steps; i++) {
      const x = domainMin + ((domainMax - domainMin) * i) / steps
      curve.push({ x, y: values.length * width * normalPdf(x, mu, so) })
    }
  }
  return { bins, binWidth: width, domainMin, domainMax, curve }
}

// ---------------------------------------------------------------------------
// Dataset analysis (what the page renders)
// ---------------------------------------------------------------------------

export interface DatasetInput extends SpecInput {
  n: number
  raw: string
}

export interface Analysis {
  parsed: ParsedValues
  dropped: number[]
  /** Values actually analysed (complete subgroups only). */
  values: number[]
  specCheck: SpecValidation
  chart: ControlChart | null
  rules: RuleResult[]
  /** Dispersion-chart points beyond its limits. */
  dispersionOoc: number[]
  /** Distinct location/dispersion point indices signalling out of control. */
  oocIndices: number[]
  capability: Capability | null
  histogram: Histogram | null
  /** Non-blocking notes for the user (dropped values, too little data). */
  notes: string[]
}

export function analyze(input: DatasetInput): Analysis {
  const n = Math.min(MAX_N, Math.max(MIN_N, Math.floor(input.n) || 1))
  const parsed = parseValues(input.raw)
  const { subgroups, dropped } = toSubgroups(parsed.values, n)
  const values = subgroups.flat()
  const specCheck = validateSpec(input)
  const chart = n === 1 ? imrChart(values) : xbarRChart(subgroups, n)
  const notes: string[] = []
  if (dropped.length > 0) {
    notes.push(`Dropped ${dropped.length} value${dropped.length === 1 ? '' : 's'} in an incomplete final subgroup (n = ${n}): ${dropped.join(', ')}.`)
  }
  if (!chart) notes.push(n === 1 ? 'Enter at least 2 values to draw the I-MR chart.' : `Enter at least 2 complete subgroups of ${n} to draw the X̄-R chart.`)

  const rules = chart ? runRules(chart.location.values, chart.location.cl, chart.location.sigma) : []
  const dispersionOoc = chart ? beyondLimits(chart.dispersion) : []
  const oocIndices = [...new Set([...flaggedIndices(rules), ...dispersionOoc])].sort((a, b) => a - b)
  const cap = specCheck.errors.length === 0 && values.length > 0 ? capability(values, chart ? chart.sigmaWithin : null, specCheck.spec) : null

  return {
    parsed,
    dropped,
    values,
    specCheck,
    chart,
    rules,
    dispersionOoc,
    oocIndices,
    capability: cap,
    histogram: histogram(values, specCheck.spec),
    notes,
  }
}

/** Decimal places to display for a measurement set: one more than the finest input resolution, between 2 and 6. */
export function displayDigits(values: readonly number[]): number {
  let max = 0
  for (const v of values.slice(0, 500)) {
    const s = String(v)
    if (s.includes('e')) return 6
    const dot = s.indexOf('.')
    if (dot >= 0) max = Math.max(max, s.length - dot - 1)
  }
  return Math.min(6, Math.max(2, max + 1))
}

/** Rows for the subgroup table / CSV export. */
export function subgroupRows(chart: ControlChart): Record<string, number | string>[] {
  if (chart.kind === 'i-mr') {
    return chart.subgroups.map((s, i) => ({ Point: i + 1, Value: s[0], MR: chart.dispersion.values[i] ?? '' }))
  }
  return chart.subgroups.map((s, i) => {
    const row: Record<string, number | string> = { Subgroup: i + 1 }
    s.forEach((v, j) => (row[`x${j + 1}`] = v))
    row.Mean = chart.location.values[i] ?? ''
    row.Range = chart.dispersion.values[i] ?? ''
    return row
  })
}
