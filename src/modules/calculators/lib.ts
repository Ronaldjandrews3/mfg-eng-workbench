/**
 * Pure, framework-free math for the Calculators module.
 *
 * Every calculation returns a `Calc<T>`: either `{ ok: true, value }` or
 * `{ ok: false, error }` with a human-readable message. Callers never receive
 * NaN or Infinity in a successful result.
 */

export type Calc<T> = { ok: true; value: T } | { ok: false; error: string }
export type BenchTone = 'good' | 'warn' | 'bad'

/** Float slack used when comparing against limits such as takt (avoids 60.000000001 > 60). */
export const EPS = 1e-9

function ok<T>(value: T): Calc<T> {
  return { ok: true, value }
}
function fail(error: string): { ok: false; error: string } {
  return { ok: false, error }
}
const isNum = (n: number) => Number.isFinite(n)

/** Plain decimal or scientific notation only — no hex/octal/binary literals, no "Infinity". */
const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/

/**
 * Parse a user-entered value. Blank, whitespace-only, non-decimal (e.g. "0x10", "0b1", "Infinity")
 * or non-finite input → NaN.
 */
export function parseNum(input: string | number | null | undefined): number {
  if (typeof input === 'number') return Number.isFinite(input) ? input : NaN
  if (typeof input !== 'string') return NaN
  const s = input.trim()
  if (!DECIMAL.test(s)) return NaN
  const n = Number(s)
  return Number.isFinite(n) ? n : NaN
}

/** Display label for a possibly missing name (persisted rows may lack one). */
const labelOf = (name: unknown, fallback: string) => (typeof name === 'string' ? name.trim() : '') || fallback

/** Round to `digits` significant figures (for display of conversions). Non-finite → NaN. */
export function sig(n: number, digits = 6): number {
  if (!Number.isFinite(n)) return NaN
  if (n === 0) return 0
  return Number(n.toPrecision(digits))
}

/** ceil() that ignores floating-point fuzz just above an integer (3.0000000000000004 → 3). */
export function safeCeil(x: number): number {
  return Math.ceil(x - EPS)
}

// ---------------------------------------------------------------------------
// 1. Takt time & line rate
// ---------------------------------------------------------------------------

export interface TaktInput {
  shiftMinutes: number
  breakMinutes: number
  shiftsPerDay: number
  demandPerDay: number
  /** Total manual work content per unit (s). NaN = not entered. */
  workContentSec?: number
  /** Stations / operators currently on the line. NaN = not entered. */
  stationsAvailable?: number
}

export interface TaktResult {
  netMinutesPerShift: number
  availableSecPerDay: number
  taktSec: number
  requiredPerHour: number
  /** Present only when work content was entered. */
  line: null | {
    workContentSec: number
    requiredStations: number
    stationsAvailable: number | null
    /** Daily capacity with the available stations, assuming a perfectly balanced line. */
    capacityPerDay: number | null
    canMeetDemand: boolean | null
  }
}

export function taktTime(input: TaktInput): Calc<TaktResult> {
  const { shiftMinutes, breakMinutes, shiftsPerDay, demandPerDay } = input
  if (!isNum(shiftMinutes) || shiftMinutes <= 0) return fail('Shift length must be greater than 0 min.')
  if (!isNum(breakMinutes) || breakMinutes < 0) return fail('Breaks must be 0 min or more.')
  if (breakMinutes >= shiftMinutes) return fail('Breaks must be shorter than the shift.')
  if (!isNum(shiftsPerDay) || shiftsPerDay <= 0) return fail('Shifts per day must be greater than 0.')
  if (!isNum(demandPerDay) || demandPerDay <= 0) return fail('Customer demand must be greater than 0 units/day.')

  const netMinutesPerShift = shiftMinutes - breakMinutes
  const availableSecPerDay = netMinutesPerShift * 60 * shiftsPerDay
  const taktSec = availableSecPerDay / demandPerDay
  const requiredPerHour = demandPerDay / ((netMinutesPerShift * shiftsPerDay) / 60)

  let line: TaktResult['line'] = null
  const work = input.workContentSec ?? NaN
  if (!Number.isNaN(work)) {
    if (!isNum(work) || work <= 0) return fail('Work content must be greater than 0 s.')
    const requiredStations = safeCeil(work / taktSec)
    const avail = input.stationsAvailable ?? NaN
    let stationsAvailable: number | null = null
    let capacityPerDay: number | null = null
    let canMeetDemand: boolean | null = null
    if (!Number.isNaN(avail)) {
      if (!isNum(avail) || avail <= 0 || !Number.isInteger(avail)) return fail('Stations available must be a whole number greater than 0.')
      stationsAvailable = avail
      capacityPerDay = Math.floor((availableSecPerDay * avail) / work + EPS)
      canMeetDemand = avail >= requiredStations
    }
    line = { workContentSec: work, requiredStations, stationsAvailable, capacityPerDay, canMeetDemand }
  }

  return ok({ netMinutesPerShift, availableSecPerDay, taktSec, requiredPerHour, line })
}

// ---------------------------------------------------------------------------
// 2. OEE
// ---------------------------------------------------------------------------

export interface OeeInput {
  plannedMin: number
  downtimeMin: number
  idealCycleSec: number
  totalCount: number
  goodCount: number
}

export interface OeeResult {
  runTimeMin: number
  availability: number
  /** Unclamped performance — may exceed 1 when the inputs are inconsistent. */
  performanceRaw: number
  /** Performance clamped to [0, 1] for display and for the OEE product. */
  performance: number
  quality: number
  oee: number
  /** True when performance > 100 %: ideal cycle time is too long or counts are wrong. */
  performanceDataError: boolean
}

export const OEE_BENCHMARKS = {
  availability: { target: 0.9, warn: 0.8 },
  performance: { target: 0.95, warn: 0.85 },
  quality: { target: 0.999, warn: 0.97 },
  oee: { target: 0.85, warn: 0.6 },
} as const

export type OeeMetric = keyof typeof OEE_BENCHMARKS

/** World-class benchmark tone: at/above target → good, above warn floor → warn, else bad. */
export function oeeTone(metric: OeeMetric, value: number): BenchTone {
  const b = OEE_BENCHMARKS[metric]
  if (!isNum(value)) return 'bad'
  if (value >= b.target - EPS) return 'good'
  if (value >= b.warn - EPS) return 'warn'
  return 'bad'
}

export function oee(input: OeeInput): Calc<OeeResult> {
  const { plannedMin, downtimeMin, idealCycleSec, totalCount, goodCount } = input
  if (!isNum(plannedMin) || plannedMin <= 0) return fail('Planned production time must be greater than 0 min.')
  if (!isNum(downtimeMin) || downtimeMin < 0) return fail('Downtime must be 0 min or more.')
  if (downtimeMin >= plannedMin) return fail('Downtime must be less than planned production time.')
  if (!isNum(idealCycleSec) || idealCycleSec <= 0) return fail('Ideal cycle time must be greater than 0 s.')
  if (!isNum(totalCount) || totalCount <= 0 || !Number.isInteger(totalCount)) return fail('Total count must be a whole number greater than 0.')
  if (!isNum(goodCount) || goodCount < 0 || !Number.isInteger(goodCount)) return fail('Good count must be a whole number, 0 or more.')
  if (goodCount > totalCount) return fail('Good count cannot exceed total count.')

  const runTimeMin = plannedMin - downtimeMin
  const availability = runTimeMin / plannedMin
  const performanceRaw = (idealCycleSec * totalCount) / (runTimeMin * 60)
  const performance = Math.min(1, performanceRaw)
  const quality = goodCount / totalCount
  return ok({
    runTimeMin,
    availability,
    performanceRaw,
    performance,
    quality,
    oee: availability * performance * quality,
    performanceDataError: performanceRaw > 1 + EPS,
  })
}

// ---------------------------------------------------------------------------
// 3. Tolerance stack-up
// ---------------------------------------------------------------------------

export interface StackDim {
  name: string
  nominal: number
  /** Upper tolerance magnitude (≥ 0): max size = nominal + plus. */
  plus: number
  /** Lower tolerance magnitude (≥ 0): min size = nominal − minus. */
  minus: number
  /** +1 if the dimension increases the gap, −1 if it reduces it. */
  direction: 1 | -1
}

export interface SpecLimits {
  lsl?: number
  usl?: number
}

export interface StackResult {
  nominal: number
  wcMin: number
  wcMax: number
  /** Stack of mean-shifted dimensions: Σ d·(nominal + (plus − minus)/2). */
  mean: number
  /** √Σ halfTol², halfTol = (plus + minus)/2. */
  rss: number
  rssMin: number
  rssMax: number
  contributions: { name: string; halfTol: number; varianceShare: number }[]
  /** null when no spec limits were given. */
  wcPass: boolean | null
  rssPass: boolean | null
}

function withinSpec(min: number, max: number, lsl: number, usl: number): boolean | null {
  const hasL = isNum(lsl)
  const hasU = isNum(usl)
  if (!hasL && !hasU) return null
  return (!hasL || min >= lsl - EPS) && (!hasU || max <= usl + EPS)
}

export function stackUp(dims: StackDim[], limits: SpecLimits = {}): Calc<StackResult> {
  if (dims.length === 0) return fail('Add at least one dimension to the stack.')
  for (let i = 0; i < dims.length; i++) {
    const d = dims[i]
    const label = labelOf(d.name, `row ${i + 1}`)
    if (!isNum(d.nominal)) return fail(`Enter a nominal for ${label}.`)
    if (!isNum(d.plus) || d.plus < 0) return fail(`Plus tolerance for ${label} must be a number ≥ 0.`)
    if (!isNum(d.minus) || d.minus < 0) return fail(`Minus tolerance for ${label} must be a number ≥ 0 (enter the magnitude).`)
    if (d.direction !== 1 && d.direction !== -1) return fail(`Direction for ${label} must be +1 or −1.`)
  }
  const lsl = limits.lsl ?? NaN
  const usl = limits.usl ?? NaN
  if (isNum(lsl) && isNum(usl) && lsl > usl) return fail('Gap LSL must not exceed USL.')

  let nominal = 0
  let wcMax = 0
  let wcMin = 0
  let mean = 0
  let sumSq = 0
  const halves: number[] = []
  for (const d of dims) {
    nominal += d.direction * d.nominal
    // A positive-direction dim reaches its max at +plus; a negative one pushes the gap up when it is at its smallest (−minus).
    wcMax += d.direction === 1 ? d.nominal + d.plus : -(d.nominal - d.minus)
    wcMin += d.direction === 1 ? d.nominal - d.minus : -(d.nominal + d.plus)
    const half = (d.plus + d.minus) / 2
    mean += d.direction * (d.nominal + (d.plus - d.minus) / 2)
    sumSq += half * half
    halves.push(half)
  }
  const rss = Math.sqrt(sumSq)
  const rssMin = mean - rss
  const rssMax = mean + rss
  const contributions = dims.map((d, i) => ({
    name: typeof d.name === 'string' ? d.name : '',
    halfTol: halves[i],
    varianceShare: sumSq > 0 ? (halves[i] * halves[i]) / sumSq : 0,
  }))

  return ok({
    nominal,
    wcMin,
    wcMax,
    mean,
    rss,
    rssMin,
    rssMax,
    contributions,
    wcPass: withinSpec(wcMin, wcMax, lsl, usl),
    rssPass: withinSpec(rssMin, rssMax, lsl, usl),
  })
}

// ---------------------------------------------------------------------------
// 4. Line balancing
// ---------------------------------------------------------------------------

export interface BalanceTask {
  name: string
  time: number
}

export interface BalanceStation {
  /** 1-based station number. */
  index: number
  tasks: { name: string; time: number; taskIndex: number }[]
  load: number
  /** takt − load; negative when the station is overloaded. */
  idle: number
  overloaded: boolean
}

export interface BalanceResult {
  stations: BalanceStation[]
  totalWork: number
  maxStationTime: number
  /** Balance efficiency vs. the bottleneck: Σ task / (stations × max station time). */
  efficiency: number
  /** 1 − efficiency. */
  balanceDelay: number
  /** Efficiency vs. takt (line utilisation): Σ task / (stations × takt). Can exceed 1 when stations are overloaded. */
  efficiencyVsTakt: number
  /** ⌈Σ task / takt⌉. */
  theoreticalMinStations: number
  /** 0-based indexes of tasks whose time alone exceeds takt. */
  overTaktTasks: number[]
}

/**
 * Sequential fill (keeps the given precedence order): tasks are added to the
 * current station until the next one would push it past takt, then a new
 * station opens. A task longer than takt gets its own (overloaded) station.
 */
export function balanceLine(tasks: BalanceTask[], taktSec: number): Calc<BalanceResult> {
  if (!isNum(taktSec) || taktSec <= 0) return fail('Takt time must be greater than 0 s.')
  if (tasks.length === 0) return fail('Add at least one task.')
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i]
    if (!isNum(t.time) || t.time <= 0) return fail(`Time for ${labelOf(t.name, `task ${i + 1}`)} must be greater than 0 s.`)
  }

  const stations: BalanceStation[] = []
  let current: BalanceStation | null = null
  const overTaktTasks: number[] = []
  tasks.forEach((t, i) => {
    if (t.time > taktSec + EPS) overTaktTasks.push(i)
    if (current === null || current.load + t.time > taktSec + EPS) {
      current = { index: stations.length + 1, tasks: [], load: 0, idle: 0, overloaded: false }
      stations.push(current)
    }
    current.tasks.push({ name: typeof t.name === 'string' ? t.name : '', time: t.time, taskIndex: i })
    current.load += t.time
  })
  for (const s of stations) {
    s.idle = taktSec - s.load
    s.overloaded = s.load > taktSec + EPS
  }

  const totalWork = tasks.reduce((sum, t) => sum + t.time, 0)
  let maxStationTime = 0
  for (const s of stations) if (s.load > maxStationTime) maxStationTime = s.load
  const efficiency = totalWork / (stations.length * maxStationTime)
  return ok({
    stations,
    totalWork,
    maxStationTime,
    efficiency,
    balanceDelay: 1 - efficiency,
    efficiencyVsTakt: totalWork / (stations.length * taktSec),
    theoreticalMinStations: safeCeil(totalWork / taktSec),
    overTaktTasks,
  })
}

// ---------------------------------------------------------------------------
// 5. Unit conversion
// ---------------------------------------------------------------------------

const LBF_N = 4.4482216152605 // exact (international avoirdupois pound × g0)
const KGF_N = 9.80665 // exact (standard gravity)
const IN_M = 0.0254 // exact

interface LinearUnit {
  id: string
  label: string
  /** Size of one unit expressed in the category's base unit. */
  factor: number
}

export interface UnitCategory {
  id: string
  label: string
  units: { id: string; label: string }[]
  /** Reject negative inputs (e.g. Ra cannot be negative). */
  nonNegative?: boolean
  note: string
}

const LINEAR: Record<string, { base: string; units: LinearUnit[]; nonNegative?: boolean }> = {
  length: {
    base: 'mm',
    units: [
      { id: 'mm', label: 'mm', factor: 1 },
      { id: 'in', label: 'in', factor: IN_M * 1000 },
      { id: 'um', label: 'µm', factor: 0.001 },
      { id: 'thou', label: 'thou (mil)', factor: IN_M },
    ],
  },
  torque: {
    base: 'Nm',
    units: [
      { id: 'Nm', label: 'N·m', factor: 1 },
      { id: 'lbf_ft', label: 'lbf·ft', factor: LBF_N * IN_M * 12 },
      { id: 'lbf_in', label: 'lbf·in', factor: LBF_N * IN_M },
      { id: 'kgf_cm', label: 'kgf·cm', factor: KGF_N / 100 },
    ],
  },
  pressure: {
    base: 'Pa',
    units: [
      { id: 'bar', label: 'bar', factor: 1e5 },
      { id: 'psi', label: 'psi', factor: LBF_N / (IN_M * IN_M) },
      { id: 'kPa', label: 'kPa', factor: 1e3 },
      { id: 'MPa', label: 'MPa', factor: 1e6 },
    ],
  },
  force: {
    base: 'N',
    units: [
      { id: 'N', label: 'N', factor: 1 },
      { id: 'lbf', label: 'lbf', factor: LBF_N },
      { id: 'kgf', label: 'kgf', factor: KGF_N },
    ],
  },
  roughness: {
    base: 'um',
    nonNegative: true,
    units: [
      { id: 'um', label: 'Ra µm', factor: 1 },
      { id: 'uin', label: 'Ra µin', factor: IN_M },
    ],
  },
}

export const UNIT_CATEGORIES: UnitCategory[] = [
  { id: 'length', label: 'Length', units: LINEAR.length.units, note: '1 in = 25.4 mm (exact); 1 thou = 0.001 in = 25.4 µm.' },
  { id: 'torque', label: 'Torque', units: LINEAR.torque.units, note: '1 lbf·ft = 1.35582 N·m = 12 lbf·in; 1 kgf·cm = 0.0980665 N·m.' },
  { id: 'pressure', label: 'Pressure', units: LINEAR.pressure.units, note: '1 bar = 100 kPa = 14.5038 psi; 1 psi = 6.89476 kPa (gauge vs absolute is preserved).' },
  { id: 'temperature', label: 'Temperature', units: [{ id: 'C', label: '°C' }, { id: 'F', label: '°F' }, { id: 'K', label: 'K' }], note: '°F = °C × 9/5 + 32; K = °C + 273.15. Below 0 K is rejected.' },
  { id: 'force', label: 'Force', units: LINEAR.force.units, note: '1 lbf = 4.44822 N; 1 kgf = 9.80665 N (exact).' },
  { id: 'roughness', label: 'Surface roughness (Ra)', units: LINEAR.roughness.units, nonNegative: true, note: '1 µm = 39.37 µin; 1 µin = 0.0254 µm. Ra 0.8 µm ≈ 32 µin.' },
]

function toKelvin(value: number, unit: string): number {
  if (unit === 'C') return value + 273.15
  if (unit === 'F') return ((value - 32) * 5) / 9 + 273.15
  if (unit === 'K') return value
  return NaN
}
function fromKelvin(k: number, unit: string): number {
  if (unit === 'C') return k - 273.15
  if (unit === 'F') return ((k - 273.15) * 9) / 5 + 32
  if (unit === 'K') return k
  return NaN
}

export function convert(category: string, value: number, from: string, to: string): Calc<number> {
  if (!isNum(value)) return fail('Enter a number to convert.')
  if (category === 'temperature') {
    const k = toKelvin(value, from)
    const out = fromKelvin(k, to)
    if (!isNum(k) || !isNum(out)) return fail('Unknown temperature unit.')
    if (k < -EPS) return fail('Temperature is below absolute zero (0 K).')
    return ok(out)
  }
  const cat = LINEAR[category]
  if (!cat) return fail(`Unknown quantity "${category}".`)
  const f = cat.units.find((u) => u.id === from)
  const t = cat.units.find((u) => u.id === to)
  if (!f || !t) return fail('Unknown unit.')
  if (cat.nonNegative && value < 0) return fail('Value cannot be negative for this quantity.')
  return ok((value * f.factor) / t.factor)
}

/** Convert `value` (in `from`) to every unit of the category. */
export function convertAll(category: string, value: number, from: string): Calc<{ unit: string; label: string; value: number }[]> {
  const cat = UNIT_CATEGORIES.find((c) => c.id === category)
  if (!cat) return fail(`Unknown quantity "${category}".`)
  const out: { unit: string; label: string; value: number }[] = []
  for (const u of cat.units) {
    const r = convert(category, value, from, u.id)
    if (!r.ok) return r
    out.push({ unit: u.id, label: u.label, value: r.value })
  }
  return ok(out)
}
