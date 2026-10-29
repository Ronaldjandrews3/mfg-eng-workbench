/**
 * Downtime & OEE — pure calculations. No React, no storage, no `new Date()` without an argument:
 * every time-dependent function takes the reference time or range explicitly so tests are deterministic.
 *
 * DATE-RANGE RULE (used everywhere in this module)
 * - A range is half-open: [start, end). `rangeFromDays('2026-01-10', '2026-01-11')` is
 *   Jan 10 00:00 local (inclusive) up to Jan 12 00:00 local (exclusive), i.e. both calendar days in full.
 * - An event belongs to a range when it overlaps it: event.start < range.end && event.end > range.start.
 *   An event starting exactly at range.start is included; one ending exactly at range.start, or starting
 *   exactly at range.end, is not.
 * - An event that spans a boundary contributes only the minutes inside the range (clipped), but still
 *   counts as one stop/failure in that range.
 * - All calendar-day logic (ranges, daily buckets, shifts) uses the browser's local time zone.
 */

export const CATEGORIES = [
  'Mechanical',
  'Electrical',
  'Changeover/Setup',
  'Material shortage',
  'Quality',
  'Operator/Labor',
  'Planned maintenance',
  'Other',
] as const
export type Category = (typeof CATEGORIES)[number]

export interface DowntimeEvent {
  id: string
  machine: string
  line: string
  category: Category
  reason: string
  /** ISO 8601 timestamps. end > start is an invariant of stored events. */
  start: string
  end: string
  planned: boolean
  reportedBy: string
  /** Seeded demo record — removed by "Clear demo data". */
  demo?: boolean
}

export interface DateRange {
  start: Date
  /** Exclusive. */
  end: Date
}

const MS_PER_MIN = 60_000
const MS_PER_DAY = 86_400_000

// ---------------------------------------------------------------- dates

const pad = (n: number) => String(n).padStart(2, '0')

/** Local calendar day key, e.g. '2026-01-31'. */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Parse 'YYYY-MM-DD' as local midnight (Date('YYYY-MM-DD') would be UTC). */
export function parseDay(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return dayKey(d) === s ? d : null
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** Calendar-day arithmetic in local time (DST-safe). */
export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds())
}

/** Inclusive calendar days `from`..`to` → half-open range. Null if invalid or reversed. */
export function rangeFromDays(from: string, to: string): DateRange | null {
  const a = parseDay(from)
  const b = parseDay(to)
  if (!a || !b || b < a) return null
  return { start: a, end: addDays(b, 1) }
}

/** The last `n` calendar days including today. */
export function lastNDays(now: Date, n: number): DateRange {
  const today = startOfDay(now)
  return { start: addDays(today, -(n - 1)), end: addDays(today, 1) }
}

/** Number of calendar days in a range (rounded so 23/25-hour DST days still count as one). */
export function rangeDays(r: DateRange): number {
  return Math.max(0, Math.round((r.end.getTime() - r.start.getTime()) / MS_PER_DAY))
}

/** ISO → value for <input type="datetime-local"> ('YYYY-MM-DDTHH:mm', local). */
export function toLocalInput(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Parse a datetime-local value (no offset → local time per ECMAScript). */
export function parseLocalInput(s: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) return null
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Short human label 'YYYY-MM-DD HH:mm' in local time. */
export function formatDateTime(iso: string): string {
  return toLocalInput(iso).replace('T', ' ')
}

// ---------------------------------------------------------------- durations & ranges

/** Minutes between two ISO timestamps; NaN when either is invalid. May be ≤ 0 (caller validates). */
export function durationMinutes(startIso: string, endIso: string): number {
  const s = Date.parse(startIso)
  const e = Date.parse(endIso)
  if (Number.isNaN(s) || Number.isNaN(e)) return NaN
  return (e - s) / MS_PER_MIN
}

/** ISO end timestamp = start + minutes. */
export function deriveEnd(startIso: string, minutes: number): string {
  return new Date(Date.parse(startIso) + minutes * MS_PER_MIN).toISOString()
}

export function eventMinutes(e: DowntimeEvent): number {
  return durationMinutes(e.start, e.end)
}

/** Minutes of the event that fall inside the range (0 when disjoint). */
export function overlapMinutes(e: DowntimeEvent, r: DateRange): number {
  const s = Math.max(Date.parse(e.start), r.start.getTime())
  const en = Math.min(Date.parse(e.end), r.end.getTime())
  return en > s ? (en - s) / MS_PER_MIN : 0
}

export function overlapsRange(e: DowntimeEvent, r: DateRange): boolean {
  return Date.parse(e.start) < r.end.getTime() && Date.parse(e.end) > r.start.getTime()
}

// ---------------------------------------------------------------- filtering & sorting

export interface EventFilters {
  /** Empty string = all. */
  line: string
  machine: string
  category: string
}

export const NO_FILTERS: EventFilters = { line: '', machine: '', category: '' }

export function filterEvents(events: DowntimeEvent[], f: EventFilters, range: DateRange | null): DowntimeEvent[] {
  return events.filter(
    (e) =>
      (!f.line || e.line === f.line) &&
      (!f.machine || e.machine === f.machine) &&
      (!f.category || e.category === f.category) &&
      (!range || overlapsRange(e, range)),
  )
}

export function sortByStart(events: DowntimeEvent[], dir: 'asc' | 'desc'): DowntimeEvent[] {
  const sign = dir === 'asc' ? 1 : -1
  return [...events].sort((a, b) => sign * (Date.parse(a.start) - Date.parse(b.start)) || a.id.localeCompare(b.id))
}

export function uniqueSorted(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b))
}

// ---------------------------------------------------------------- Pareto

export interface ParetoItem {
  key: string
  minutes: number
  /** Fraction of total, 0..1. */
  pct: number
  /** Cumulative fraction including this item, 0..1. */
  cumPct: number
  /** Part of the "vital few": the items needed to reach 80% of the total. */
  vital: boolean
}

/**
 * Aggregate by key, sort descending (ties: key A→Z), compute cumulative %.
 * Vital-few rule: an item is vital when the cumulative share *before* it is below 80%, i.e. we take items
 * in order until the running total reaches ≥ 80% — the item that crosses (or lands exactly on) 80% is included,
 * nothing after it is. Zero/negative/non-finite entries are dropped.
 */
export function pareto(entries: ReadonlyArray<{ key: string; minutes: number }>): ParetoItem[] {
  const totals = new Map<string, number>()
  for (const { key, minutes } of entries) {
    if (!Number.isFinite(minutes) || minutes <= 0) continue
    totals.set(key, (totals.get(key) ?? 0) + minutes)
  }
  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const total = sorted.reduce((s, [, m]) => s + m, 0)
  let cum = 0
  return sorted.map(([key, minutes]) => {
    // Compare 5·prev < 4·total instead of prev/total < 0.8 to avoid float drift at exactly 80%.
    const vital = 5 * cum < 4 * total
    cum += minutes
    return { key, minutes, pct: minutes / total, cumPct: cum / total, vital }
  })
}

export type ParetoDimension = 'category' | 'machine'

/** Pareto of downtime minutes (clipped to range) by category or machine. Planned + unplanned. */
export function paretoBy(events: DowntimeEvent[], range: DateRange | null, dim: ParetoDimension): ParetoItem[] {
  return pareto(
    events.map((e) => ({
      key: dim === 'category' ? e.category : e.machine,
      minutes: range ? overlapMinutes(e, range) : eventMinutes(e),
    })),
  )
}

// ---------------------------------------------------------------- reliability

export interface ReliabilityMetrics {
  /** Minutes; null when failures = 0. */
  mttr: number | null
  /** Minutes; null when failures = 0. */
  mtbf: number | null
  /** MTBF / (MTBF + MTTR), 0..1; null when failures = 0. */
  availability: number | null
}

/**
 * MTTR = unplanned downtime / failures
 * MTBF = (scheduled time − unplanned downtime) / failures
 * A    = MTBF / (MTBF + MTTR)
 * MTBF and A need a scheduled time: when it is missing, 0 or non-finite they are null (shown as —), never 0.
 */
export function reliabilityMetrics(failures: number, unplannedMin: number, scheduledMin: number): ReliabilityMetrics {
  if (!(failures > 0)) return { mttr: null, mtbf: null, availability: null }
  const mttr = unplannedMin / failures
  if (!Number.isFinite(scheduledMin) || scheduledMin <= 0) return { mttr, mtbf: null, availability: null }
  const mtbf = Math.max(0, scheduledMin - unplannedMin) / failures
  const denom = mtbf + mttr
  return { mttr, mtbf, availability: denom > 0 ? mtbf / denom : null }
}

export interface ReliabilityRow extends ReliabilityMetrics {
  machine: string
  line: string
  /** Unplanned events overlapping the range. Planned events are never failures. */
  failures: number
  unplannedMin: number
  plannedMin: number
  totalMin: number
}

/** Per-machine reliability for the range. Scheduled time = range days × hoursPerDay. Sorted by total downtime desc. */
export function reliability(events: DowntimeEvent[], range: DateRange, hoursPerDay: number): ReliabilityRow[] {
  const scheduledMin = rangeDays(range) * (Number.isFinite(hoursPerDay) && hoursPerDay > 0 ? hoursPerDay : 0) * 60
  const byMachine = new Map<string, ReliabilityRow>()
  for (const e of events) {
    const mins = overlapMinutes(e, range)
    if (mins <= 0) continue
    const row = byMachine.get(e.machine) ?? {
      machine: e.machine,
      line: e.line,
      failures: 0,
      unplannedMin: 0,
      plannedMin: 0,
      totalMin: 0,
      mttr: null,
      mtbf: null,
      availability: null,
    }
    if (e.planned) row.plannedMin += mins
    else {
      row.unplannedMin += mins
      row.failures += 1
    }
    row.totalMin += mins
    byMachine.set(e.machine, row)
  }
  return [...byMachine.values()]
    .map((r) => ({ ...r, ...reliabilityMetrics(r.failures, r.unplannedMin, scheduledMin) }))
    .sort((a, b) => b.totalMin - a.totalMin || a.machine.localeCompare(b.machine))
}

// ---------------------------------------------------------------- daily trend

export interface DailyBucket {
  date: string
  planned: number
  unplanned: number
  total: number
}

/** One bucket per local calendar day in the range; events crossing midnight are split between days. */
export function dailyTrend(events: DowntimeEvent[], range: DateRange): DailyBucket[] {
  const buckets: DailyBucket[] = []
  for (let day = startOfDay(range.start); day < range.end; day = addDays(day, 1)) {
    const dayRange: DateRange = { start: day < range.start ? range.start : day, end: addDays(day, 1) < range.end ? addDays(day, 1) : range.end }
    let planned = 0
    let unplanned = 0
    for (const e of events) {
      const m = overlapMinutes(e, dayRange)
      if (e.planned) planned += m
      else unplanned += m
    }
    buckets.push({ date: dayKey(day), planned, unplanned, total: planned + unplanned })
  }
  return buckets
}

// ---------------------------------------------------------------- event form validation

export interface EventDraft {
  machine: string
  line: string
  category: string
  reason: string
  /** datetime-local value */
  start: string
  endMode: 'end' | 'duration'
  /** datetime-local value (endMode 'end') */
  end: string
  /** minutes as typed (endMode 'duration') */
  duration: string
  planned: boolean
  reportedBy: string
}

export type DraftErrors = Partial<Record<'machine' | 'line' | 'category' | 'start' | 'end' | 'duration', string>>

export const EMPTY_DRAFT: EventDraft = {
  machine: '',
  line: '',
  category: 'Mechanical',
  reason: '',
  start: '',
  endMode: 'end',
  end: '',
  duration: '',
  planned: false,
  reportedBy: '',
}

export function eventToDraft(e: DowntimeEvent): EventDraft {
  return {
    machine: e.machine,
    line: e.line,
    category: e.category,
    reason: e.reason,
    start: toLocalInput(e.start),
    endMode: 'end',
    end: toLocalInput(e.end),
    duration: String(Math.round(eventMinutes(e) * 100) / 100),
    planned: e.planned,
    reportedBy: e.reportedBy,
  }
}

function isCategory(s: unknown): s is Category {
  return typeof s === 'string' && (CATEGORIES as readonly string[]).includes(s)
}

/** Validate a form draft. On success returns the normalised event fields (ISO start/end). */
export function validateDraft(d: EventDraft): { errors: DraftErrors; value?: Omit<DowntimeEvent, 'id'> } {
  const errors: DraftErrors = {}
  if (!d.machine.trim()) errors.machine = 'Machine is required'
  if (!d.line.trim()) errors.line = 'Line is required'
  if (!isCategory(d.category)) errors.category = 'Pick a category'
  const start = parseLocalInput(d.start)
  if (!start) errors.start = 'Start date-time is required'

  let endIso: string | null = null
  if (d.endMode === 'duration') {
    const minutes = d.duration.trim() === '' ? NaN : Number(d.duration)
    if (!Number.isFinite(minutes) || minutes <= 0) errors.duration = 'Duration must be greater than 0 minutes'
    else if (start) endIso = deriveEnd(start.toISOString(), minutes)
  } else {
    const end = parseLocalInput(d.end)
    if (!end) errors.end = 'End date-time is required'
    else if (start && end.getTime() <= start.getTime()) errors.end = 'End must be after start'
    else if (start) endIso = end.toISOString()
  }

  if (Object.keys(errors).length > 0 || !start || !endIso) return { errors }
  return {
    errors,
    value: {
      machine: d.machine.trim(),
      line: d.line.trim(),
      category: d.category as Category,
      reason: d.reason.trim(),
      start: start.toISOString(),
      end: endIso,
      planned: d.planned,
      reportedBy: d.reportedBy.trim(),
    },
  }
}

// ---------------------------------------------------------------- storage sanitising

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

/** Keep only well-formed events (valid timestamps, end > start). Never throws. */
export function sanitizeEvents(raw: unknown): DowntimeEvent[] {
  if (!Array.isArray(raw)) return []
  const out: DowntimeEvent[] = []
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    const start = str(o.start)
    const end = str(o.end)
    if (!(durationMinutes(start, end) > 0)) continue
    out.push({
      id: str(o.id) || `${start}-${out.length}`,
      machine: str(o.machine) || 'Unknown',
      line: str(o.line) || 'Unknown',
      category: isCategory(o.category) ? o.category : 'Other',
      reason: str(o.reason),
      start,
      end,
      planned: o.planned === true,
      reportedBy: str(o.reportedBy),
      ...(o.demo === true ? { demo: true } : {}),
    })
  }
  return out
}

// ---------------------------------------------------------------- OEE

export interface OeeInput {
  plannedMin: number
  runMin: number
  idealCycleSec: number
  totalCount: number
  goodCount: number
}

export interface OeeResult {
  availability: number | null
  performance: number | null
  quality: number | null
  oee: number | null
  /** Blocking problems (record should not be saved). */
  errors: string[]
  /** Suspicious but computable (e.g. performance > 100%). */
  warnings: string[]
  /** Unclamped performance; may exceed 1 when the inputs are inconsistent. */
  performanceRaw: number | null
  /**
   * True when performance > 100 % — the ideal cycle time is too long or the counts are wrong.
   * `performance` (and therefore OEE) is clamped to 100 %, matching the Calculators module.
   */
  performanceDataError: boolean
}

/**
 * A = run / planned; P = (ideal cycle × total) / run; Q = good / total; OEE = A × P × Q.
 * - P > 100 % is a data error: P is clamped to 1 for display and OEE, `performanceDataError` is set and a warning added.
 * - planned ≤ 0 → error, nothing computed.
 * - good > total → error, Q and OEE null (A, P still shown).
 * - run = 0 → A = 0, P undefined, OEE = 0 (nothing was produced in planned time).
 */
export function computeOee(i: OeeInput): OeeResult {
  const errors: string[] = []
  const warnings: string[] = []
  const nul: OeeResult = { availability: null, performance: null, quality: null, oee: null, errors, warnings, performanceRaw: null, performanceDataError: false }
  const finite = [i.plannedMin, i.runMin, i.idealCycleSec, i.totalCount, i.goodCount].every(Number.isFinite)
  if (!finite) {
    errors.push('All OEE inputs must be numbers')
    return nul
  }
  if (i.plannedMin <= 0) {
    errors.push('Planned time must be greater than 0')
    return nul
  }
  if (i.runMin < 0 || i.runMin > i.plannedMin) {
    errors.push('Run time must be between 0 and planned time')
    return nul
  }
  if (i.totalCount < 0 || i.goodCount < 0) {
    errors.push('Counts cannot be negative')
    return nul
  }
  if (i.idealCycleSec <= 0) errors.push('Ideal cycle time must be greater than 0')
  if (i.goodCount > i.totalCount) errors.push('Good count cannot exceed total count')

  const availability = i.runMin / i.plannedMin
  const performanceRaw = i.runMin > 0 && i.idealCycleSec > 0 ? (i.idealCycleSec * i.totalCount) / 60 / i.runMin : null
  const performanceDataError = performanceRaw !== null && performanceRaw > 1 + 1e-9
  const performance = performanceRaw === null ? null : Math.min(1, performanceRaw)
  const quality = i.totalCount > 0 && i.goodCount <= i.totalCount ? i.goodCount / i.totalCount : null
  if (performanceRaw !== null && performanceDataError) {
    warnings.push(
      `Data error: performance is ${(performanceRaw * 100).toFixed(1)}% (above 100%) — check the ideal cycle time or counts. Performance is clamped to 100% for OEE.`,
    )
  }

  let oee: number | null = null
  if (i.goodCount > i.totalCount || i.idealCycleSec <= 0) oee = null
  else if (availability === 0) oee = 0
  else if (performance !== null && quality !== null) oee = availability * performance * quality
  else if (i.totalCount === 0) oee = 0
  return { availability, performance, quality, oee, errors, warnings, performanceRaw, performanceDataError }
}

export const SHIFTS = [
  { id: '1st', label: '1st (06:00–14:00)', startHour: 6, hours: 8 },
  { id: '2nd', label: '2nd (14:00–22:00)', startHour: 14, hours: 8 },
  { id: '3rd', label: '3rd (22:00–06:00)', startHour: 22, hours: 8 },
] as const
export type ShiftId = (typeof SHIFTS)[number]['id']

export function shiftWindow(date: string, shift: string): DateRange | null {
  const day = parseDay(date)
  const s = SHIFTS.find((x) => x.id === shift)
  if (!day || !s) return null
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), s.startHour)
  return { start, end: new Date(day.getFullYear(), day.getMonth(), day.getDate(), s.startHour + s.hours) }
}

/**
 * Minutes covered by the union of the events' intervals inside `win` (overlapping or touching stops are
 * merged, so concurrent stops on two machines of the same line count once).
 */
export function unionMinutes(events: DowntimeEvent[], win: DateRange): number {
  const lo = win.start.getTime()
  const hi = win.end.getTime()
  const spans: [number, number][] = []
  for (const e of events) {
    const s = Math.max(Date.parse(e.start), lo)
    const en = Math.min(Date.parse(e.end), hi)
    if (en > s) spans.push([s, en])
  }
  spans.sort((a, b) => a[0] - b[0])
  let total = 0
  let curStart = NaN
  let curEnd = NaN
  for (const [s, en] of spans) {
    if (Number.isNaN(curEnd) || s > curEnd) {
      if (!Number.isNaN(curEnd)) total += curEnd - curStart
      curStart = s
      curEnd = en
    } else if (en > curEnd) curEnd = en
  }
  if (!Number.isNaN(curEnd)) total += curEnd - curStart
  return total / MS_PER_MIN
}

/**
 * Run time derived from the log: planned time − unplanned downtime on that line inside the shift window.
 * The line is down while any of its machines is down, so overlapping stops are merged (not summed).
 * Planned stops are assumed to be already excluded from "planned time". Clamped to [0, planned].
 */
export function deriveRunTime(events: DowntimeEvent[], line: string, date: string, shift: string, plannedMin: number): { runMin: number; downtimeMin: number } | null {
  const win = shiftWindow(date, shift)
  if (!win || !Number.isFinite(plannedMin) || plannedMin <= 0) return null
  const downtimeMin = unionMinutes(
    events.filter((e) => e.line === line && !e.planned),
    win,
  )
  return { runMin: Math.min(plannedMin, Math.max(0, plannedMin - downtimeMin)), downtimeMin }
}

export interface OeeRecord extends OeeInput {
  id: string
  date: string
  line: string
  shift: string
  demo?: boolean
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : NaN
}

export function sanitizeOee(raw: unknown): OeeRecord[] {
  if (!Array.isArray(raw)) return []
  const out: OeeRecord[] = []
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    const rec: OeeRecord = {
      id: str(o.id) || `oee-${out.length}`,
      date: str(o.date),
      line: str(o.line),
      shift: str(o.shift),
      plannedMin: num(o.plannedMin),
      runMin: num(o.runMin),
      idealCycleSec: num(o.idealCycleSec),
      totalCount: num(o.totalCount),
      goodCount: num(o.goodCount),
      ...(o.demo === true ? { demo: true } : {}),
    }
    if (!parseDay(rec.date) || computeOee(rec).errors.length > 0) continue
    out.push(rec)
  }
  return out
}

const SHIFT_ORDER: Record<string, number> = { '1st': 0, '2nd': 1, '3rd': 2 }

/** Chronological order: date, then shift. */
export function sortOee(records: OeeRecord[]): OeeRecord[] {
  return [...records].sort((a, b) => a.date.localeCompare(b.date) || (SHIFT_ORDER[a.shift] ?? 9) - (SHIFT_ORDER[b.shift] ?? 9) || a.line.localeCompare(b.line))
}

// ---------------------------------------------------------------- export

export function eventsToCsvRows(events: DowntimeEvent[]) {
  return events.map((e) => ({
    machine: e.machine,
    line: e.line,
    category: e.category,
    reason: e.reason,
    start: formatDateTime(e.start),
    end: formatDateTime(e.end),
    duration_min: Math.round(eventMinutes(e) * 100) / 100,
    type: e.planned ? 'Planned' : 'Unplanned',
    reported_by: e.reportedBy,
  }))
}
