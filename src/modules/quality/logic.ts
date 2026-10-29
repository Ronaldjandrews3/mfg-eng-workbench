/**
 * PFMEA & Root Cause — all rules and data handling as pure TypeScript.
 * Components in this directory only render and call these functions.
 */
import type { CsvRow } from '../../lib/csv'

/* ------------------------------------------------------------------ */
/* Storage keys                                                        */
/* ------------------------------------------------------------------ */

export const KEYS = {
  pfmea: 'quality.pfmea',
  whys: 'quality.whys',
  fishbone: 'quality.fishbone',
  eightD: 'quality.8d',
  tab: 'quality.tab',
} as const

/* ------------------------------------------------------------------ */
/* Ratings, RPN                                                        */
/* ------------------------------------------------------------------ */

export function isValidRating(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 10
}

/**
 * Parse a rating typed by the user. Returns the integer, or an error message.
 * Blank input is an error unless `optional` (then it yields null).
 */
export function parseRating(input: string | number | null | undefined, label: string, optional = false): { value: number | null; error: string | null } {
  const raw = input === null || input === undefined ? '' : String(input).trim()
  if (raw === '') return optional ? { value: null, error: null } : { value: null, error: `${label} is required (1–10)` }
  const n = Number(raw)
  if (!/^-?\d+(\.\d+)?$/.test(raw) || !Number.isInteger(n) || n < 1 || n > 10) {
    return { value: null, error: `${label} must be a whole number from 1 to 10` }
  }
  return { value: n, error: null }
}

/** Risk Priority Number S × O × D. Returns null if any rating is invalid. */
export function rpn(s: number, o: number, d: number): number | null {
  if (!isValidRating(s) || !isValidRating(o) || !isValidRating(d)) return null
  return s * o * d
}

/* ------------------------------------------------------------------ */
/* AIAG-VDA (2019) Action Priority                                     */
/* ------------------------------------------------------------------ */

export type ActionPriority = 'H' | 'M' | 'L'

type SBand = '9-10' | '7-8' | '4-6' | '2-3' | '1'
type OBand = '8-10' | '6-7' | '4-5' | '2-3' | '1'

/**
 * AIAG-VDA FMEA Handbook (1st ed., 2019) Action Priority table for DFMEA/PFMEA.
 *
 * Encoding: AP_TABLE[severity band][occurrence band] is a 4-tuple giving the AP for
 * the detection bands in this fixed order:
 *     [ D 7-10 , D 5-6 , D 2-4 , D 1 ]
 * Each line below reproduces one row of the published table (S band, O band, then the
 * four D columns). It is a lookup, NOT a function of RPN.
 */
export const AP_TABLE: Readonly<Record<SBand, Readonly<Record<OBand, readonly [ActionPriority, ActionPriority, ActionPriority, ActionPriority]>>>> = {
  //            D: 7-10  5-6  2-4   1
  '9-10': {
    '8-10': ['H', 'H', 'H', 'H'],
    '6-7': ['H', 'H', 'H', 'H'],
    '4-5': ['H', 'H', 'H', 'M'],
    '2-3': ['H', 'M', 'L', 'L'],
    '1': ['L', 'L', 'L', 'L'],
  },
  '7-8': {
    '8-10': ['H', 'H', 'H', 'H'],
    '6-7': ['H', 'H', 'H', 'M'],
    '4-5': ['H', 'M', 'M', 'M'],
    '2-3': ['M', 'M', 'L', 'L'],
    '1': ['L', 'L', 'L', 'L'],
  },
  '4-6': {
    '8-10': ['H', 'H', 'M', 'M'],
    '6-7': ['M', 'M', 'M', 'L'],
    '4-5': ['M', 'L', 'L', 'L'],
    '2-3': ['L', 'L', 'L', 'L'],
    '1': ['L', 'L', 'L', 'L'],
  },
  '2-3': {
    '8-10': ['M', 'M', 'L', 'L'],
    '6-7': ['L', 'L', 'L', 'L'],
    '4-5': ['L', 'L', 'L', 'L'],
    '2-3': ['L', 'L', 'L', 'L'],
    '1': ['L', 'L', 'L', 'L'],
  },
  '1': {
    '8-10': ['L', 'L', 'L', 'L'],
    '6-7': ['L', 'L', 'L', 'L'],
    '4-5': ['L', 'L', 'L', 'L'],
    '2-3': ['L', 'L', 'L', 'L'],
    '1': ['L', 'L', 'L', 'L'],
  },
}

export function severityBand(s: number): SBand {
  if (s >= 9) return '9-10'
  if (s >= 7) return '7-8'
  if (s >= 4) return '4-6'
  if (s >= 2) return '2-3'
  return '1'
}

export function occurrenceBand(o: number): OBand {
  if (o >= 8) return '8-10'
  if (o >= 6) return '6-7'
  if (o >= 4) return '4-5'
  if (o >= 2) return '2-3'
  return '1'
}

/** Column index into an AP_TABLE tuple: 0 = D 7-10, 1 = D 5-6, 2 = D 2-4, 3 = D 1. */
export function detectionColumn(d: number): 0 | 1 | 2 | 3 {
  if (d >= 7) return 0
  if (d >= 5) return 1
  if (d >= 2) return 2
  return 3
}

/** Action Priority per AIAG-VDA 2019. Returns null if any rating is invalid. */
export function actionPriority(s: number, o: number, d: number): ActionPriority | null {
  if (!isValidRating(s) || !isValidRating(o) || !isValidRating(d)) return null
  return AP_TABLE[severityBand(s)][occurrenceBand(o)][detectionColumn(d)]
}

export const AP_RANK: Record<ActionPriority, number> = { H: 3, M: 2, L: 1 }
export const AP_LABEL: Record<ActionPriority, string> = { H: 'High', M: 'Medium', L: 'Low' }

/* ------------------------------------------------------------------ */
/* PFMEA rows                                                          */
/* ------------------------------------------------------------------ */

export const ACTION_STATUSES = ['Open', 'In progress', 'Done'] as const
export type ActionStatus = (typeof ACTION_STATUSES)[number]

export interface PfmeaRow {
  id: string
  step: string
  func: string
  failureMode: string
  effect: string
  s: number
  cause: string
  o: number
  prevention: string
  detectionControls: string
  d: number
  action: string
  owner: string
  due: string
  status: ActionStatus
  sAfter: number | null
  oAfter: number | null
  dAfter: number | null
}

/** Text form of a row as edited in the UI (ratings are raw strings until validated). */
export interface PfmeaDraft {
  step: string
  func: string
  failureMode: string
  effect: string
  s: string
  cause: string
  o: string
  prevention: string
  detectionControls: string
  d: string
  action: string
  owner: string
  due: string
  status: ActionStatus
  sAfter: string
  oAfter: string
  dAfter: string
}

export type DraftErrors = Partial<Record<keyof PfmeaDraft, string>>

export function emptyDraft(): PfmeaDraft {
  return {
    step: '', func: '', failureMode: '', effect: '', s: '', cause: '', o: '', prevention: '',
    detectionControls: '', d: '', action: '', owner: '', due: '', status: 'Open', sAfter: '', oAfter: '', dAfter: '',
  }
}

export function rowToDraft(r: PfmeaRow): PfmeaDraft {
  const str = (n: number | null) => (n === null ? '' : String(n))
  return {
    step: r.step, func: r.func, failureMode: r.failureMode, effect: r.effect, s: String(r.s), cause: r.cause,
    o: String(r.o), prevention: r.prevention, detectionControls: r.detectionControls, d: String(r.d),
    action: r.action, owner: r.owner, due: r.due, status: r.status,
    sAfter: str(r.sAfter), oAfter: str(r.oAfter), dAfter: str(r.dAfter),
  }
}

/** Validate a draft. Returns field errors, and the row (without id) when valid. */
export function validateDraft(draft: PfmeaDraft): { errors: DraftErrors; row: Omit<PfmeaRow, 'id'> | null } {
  const errors: DraftErrors = {}
  if (!draft.step.trim()) errors.step = 'Process step is required'
  if (!draft.failureMode.trim()) errors.failureMode = 'Failure mode is required'
  const s = parseRating(draft.s, 'Severity')
  const o = parseRating(draft.o, 'Occurrence')
  const d = parseRating(draft.d, 'Detection')
  const sa = parseRating(draft.sAfter, 'Severity after action', true)
  const oa = parseRating(draft.oAfter, 'Occurrence after action', true)
  const da = parseRating(draft.dAfter, 'Detection after action', true)
  if (s.error) errors.s = s.error
  if (o.error) errors.o = o.error
  if (d.error) errors.d = d.error
  if (sa.error) errors.sAfter = sa.error
  if (oa.error) errors.oAfter = oa.error
  if (da.error) errors.dAfter = da.error
  if (draft.due && !/^\d{4}-\d{2}-\d{2}$/.test(draft.due)) errors.due = 'Due date must be YYYY-MM-DD'
  if (Object.keys(errors).length > 0) return { errors, row: null }
  return {
    errors,
    row: {
      step: draft.step.trim(), func: draft.func.trim(), failureMode: draft.failureMode.trim(), effect: draft.effect.trim(),
      s: s.value as number, cause: draft.cause.trim(), o: o.value as number, prevention: draft.prevention.trim(),
      detectionControls: draft.detectionControls.trim(), d: d.value as number, action: draft.action.trim(),
      owner: draft.owner.trim(), due: draft.due, status: draft.status,
      sAfter: sa.value, oAfter: oa.value, dAfter: da.value,
    },
  }
}

/** Live preview of RPN/AP while typing; null when the ratings are not (yet) valid. */
export function previewDraft(draft: PfmeaDraft): { rpn: number; ap: ActionPriority } | null {
  const s = parseRating(draft.s, 'S').value
  const o = parseRating(draft.o, 'O').value
  const d = parseRating(draft.d, 'D').value
  if (s === null || o === null || d === null) return null
  return { rpn: s * o * d, ap: actionPriority(s, o, d) as ActionPriority }
}

export function isReRated(r: PfmeaRow): boolean {
  return r.sAfter !== null || r.oAfter !== null || r.dAfter !== null
}

/**
 * Ratings after recommended actions. Any after-rating left blank falls back to the
 * original rating (e.g. an action that only improves detection keeps S and O).
 */
export function afterRatings(r: PfmeaRow): { s: number; o: number; d: number } {
  return { s: r.sAfter ?? r.s, o: r.oAfter ?? r.o, d: r.dAfter ?? r.d }
}

export function rowRpn(r: PfmeaRow): number {
  return r.s * r.o * r.d
}
export function rowAp(r: PfmeaRow): ActionPriority {
  return actionPriority(r.s, r.o, r.d) ?? 'L'
}
export function rowAfterRpn(r: PfmeaRow): number {
  const a = afterRatings(r)
  return a.s * a.o * a.d
}
export function rowAfterAp(r: PfmeaRow): ActionPriority {
  const a = afterRatings(r)
  return actionPriority(a.s, a.o, a.d) ?? 'L'
}

export type ApCounts = Record<ActionPriority, number>

/** Count H/M/L before actions and after actions (using the after-ratings fallback rule). */
export function apCounts(rows: readonly PfmeaRow[]): { before: ApCounts; after: ApCounts } {
  const before: ApCounts = { H: 0, M: 0, L: 0 }
  const after: ApCounts = { H: 0, M: 0, L: 0 }
  for (const r of rows) {
    before[rowAp(r)]++
    after[rowAfterAp(r)]++
  }
  return { before, after }
}

export type SortKey = 'ap' | 'rpn' | 'status' | 'step' | 'due'
export type SortDir = 'asc' | 'desc'
export const SORT_OPTIONS: ReadonlyArray<{ value: SortKey; label: string }> = [
  { value: 'ap', label: 'Action Priority' },
  { value: 'rpn', label: 'RPN' },
  { value: 'status', label: 'Status' },
  { value: 'due', label: 'Due date' },
  { value: 'step', label: 'Process step' },
]
const STATUS_RANK: Record<ActionStatus, number> = { Open: 0, 'In progress': 1, Done: 2 }

/**
 * Stable sort. Ties under 'ap' are broken by RPN then severity (both descending,
 * regardless of direction) so the riskiest row in an AP class comes first.
 */
export function sortRows(rows: readonly PfmeaRow[], key: SortKey, dir: SortDir = 'desc'): PfmeaRow[] {
  const sign = dir === 'asc' ? 1 : -1
  const primary = (a: PfmeaRow, b: PfmeaRow): number => {
    switch (key) {
      case 'ap':
        return AP_RANK[rowAp(a)] - AP_RANK[rowAp(b)]
      case 'rpn':
        return rowRpn(a) - rowRpn(b)
      case 'status':
        return STATUS_RANK[a.status] - STATUS_RANK[b.status]
      case 'step':
        return a.step.localeCompare(b.step, undefined, { numeric: true })
      case 'due':
        // Rows without a due date always go last.
        if (!a.due || !b.due) return 0
        return a.due < b.due ? -1 : a.due > b.due ? 1 : 0
    }
  }
  return rows
    .map((r, i) => ({ r, i }))
    .sort((x, y) => {
      if (key === 'due' && (!x.r.due || !y.r.due) && x.r.due !== y.r.due) return x.r.due ? -1 : 1
      const p = primary(x.r, y.r) * sign
      if (p !== 0) return p
      if (key === 'ap') {
        const t = rowRpn(y.r) - rowRpn(x.r) || y.r.s - x.r.s
        if (t !== 0) return t
      }
      return x.i - y.i
    })
    .map((x) => x.r)
}

export interface RowFilter {
  ap: ActionPriority | 'All'
  status: ActionStatus | 'All'
  /** Which AP the AP filter applies to. */
  apBasis?: 'before' | 'after'
}

export function filterRows(rows: readonly PfmeaRow[], f: RowFilter): PfmeaRow[] {
  return rows.filter((r) => {
    if (f.status !== 'All' && r.status !== f.status) return false
    if (f.ap !== 'All') {
      const ap = f.apBasis === 'after' ? rowAfterAp(r) : rowAp(r)
      if (ap !== f.ap) return false
    }
    return true
  })
}

export function isOverdue(r: PfmeaRow, todayIso: string): boolean {
  return r.status !== 'Done' && !!r.due && r.due < todayIso
}

export const PFMEA_CSV_COLUMNS = [
  'Process step', 'Function / requirement', 'Failure mode', 'Effect', 'S', 'Cause', 'O', 'Prevention controls',
  'Detection controls', 'D', 'RPN', 'AP', 'Recommended action', 'Owner', 'Due', 'Status', 'S after', 'O after',
  'D after', 'RPN after', 'AP after',
]

export function pfmeaCsvRows(rows: readonly PfmeaRow[]): CsvRow[] {
  return rows.map((r) => {
    const a = afterRatings(r)
    const re = isReRated(r)
    return {
      'Process step': r.step, 'Function / requirement': r.func, 'Failure mode': r.failureMode, Effect: r.effect,
      S: r.s, Cause: r.cause, O: r.o, 'Prevention controls': r.prevention, 'Detection controls': r.detectionControls,
      D: r.d, RPN: rowRpn(r), AP: rowAp(r), 'Recommended action': r.action, Owner: r.owner, Due: r.due, Status: r.status,
      'S after': re ? a.s : '', 'O after': re ? a.o : '', 'D after': re ? a.d : '',
      'RPN after': re ? rowAfterRpn(r) : '', 'AP after': re ? rowAfterAp(r) : '',
    }
  })
}

/** Realistic example rows shown on first load. */
export const SEED_PFMEA: readonly PfmeaRow[] = [
  {
    id: 'seed-press-fit', step: 'OP20 Press-fit bearing into housing',
    func: 'Seat bearing to depth 12.0 ±0.1 mm at 8–14 kN', failureMode: 'Bearing not fully seated (depth short)',
    effect: 'Noise and premature bearing failure at customer', s: 8,
    cause: 'Press stroke set incorrectly after changeover', o: 5,
    prevention: 'Setup sheet and first-off approval', detectionControls: '100% force–displacement monitoring with depth window', d: 3,
    action: 'Add mechanical hard stop and depth-sensor interlock', owner: 'J. Patel', due: '2026-11-20', status: 'In progress',
    sAfter: 8, oAfter: 2, dAfter: 2,
  },
  {
    id: 'seed-weld', step: 'OP30 MIG weld bracket to frame',
    func: 'Weld length ≥ 25 mm, penetration ≥ 1.5 mm', failureMode: 'Insufficient weld penetration',
    effect: 'Bracket detaches under load (safety)', s: 9,
    cause: 'Wire feed speed drift / worn contact tip', o: 4,
    prevention: 'Contact tip change every 500 welds (PM)', detectionControls: 'Visual check; weekly cut-and-etch', d: 7,
    action: 'Install weld current/voltage monitoring with auto-reject', owner: 'M. Garcia', due: '2026-12-05', status: 'Open',
    sAfter: null, oAfter: null, dAfter: null,
  },
  {
    id: 'seed-torque', step: 'OP40 Torque M8 cover bolts',
    func: 'All 6 bolts torqued to 25 ±2 Nm', failureMode: 'Bolt missed or under-torqued',
    effect: 'Oil leak at customer', s: 7,
    cause: 'Operator skips a bolt in the sequence', o: 6,
    prevention: 'DC nutrunner with batch count', detectionControls: 'Controller requires 6 OK results before pallet release', d: 2,
    action: 'Add position-sensing arm to enforce sequence', owner: 'A. Chen', due: '2026-10-15', status: 'Open',
    sAfter: null, oAfter: 2, dAfter: null,
  },
  {
    id: 'seed-leak', step: 'OP50 Leak test housing',
    func: 'Leak rate < 2 sccm at 1.5 bar', failureMode: 'Leaking part passes test',
    effect: 'Field leak, customer complaint', s: 6,
    cause: 'Leak tester calibration drift', o: 3,
    prevention: 'Annual calibration', detectionControls: 'Leak/no-leak master check at every shift start', d: 4,
    action: '', owner: 'R. Novak', due: '', status: 'Done',
    sAfter: null, oAfter: null, dAfter: null,
  },
]

/* ------------------------------------------------------------------ */
/* Sanitising stored data (storage may be empty, stale or corrupt)     */
/* ------------------------------------------------------------------ */

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}
function str(v: unknown): string {
  return typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : ''
}
function rating(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  if (!Number.isFinite(n)) return fallback
  return Math.min(10, Math.max(1, Math.round(n)))
}
function optRating(v: unknown): number | null {
  return v === null || v === undefined || v === '' ? null : rating(v, 1)
}
function oneOf<T extends string>(v: unknown, options: readonly T[], fallback: T): T {
  return options.includes(v as T) ? (v as T) : fallback
}
function id(v: unknown, i: number, prefix: string): string {
  return typeof v === 'string' && v ? v : `${prefix}-${i}`
}

/** Coerce anything read from storage into valid PFMEA rows. `null` (never saved) means seed data. */
export function sanitizePfmea(raw: unknown): PfmeaRow[] {
  if (raw === null || raw === undefined) return SEED_PFMEA.map((r) => ({ ...r }))
  if (!Array.isArray(raw)) return []
  return raw.filter(isObj).map((r, i) => ({
    id: id(r.id, i, 'row'),
    step: str(r.step), func: str(r.func), failureMode: str(r.failureMode), effect: str(r.effect),
    s: rating(r.s, 1), cause: str(r.cause), o: rating(r.o, 1), prevention: str(r.prevention),
    detectionControls: str(r.detectionControls), d: rating(r.d, 10), action: str(r.action), owner: str(r.owner),
    due: str(r.due), status: oneOf(r.status, ACTION_STATUSES, 'Open'),
    sAfter: optRating(r.sAfter), oAfter: optRating(r.oAfter), dAfter: optRating(r.dAfter),
  }))
}

/* ------------------------------------------------------------------ */
/* 5 Whys                                                              */
/* ------------------------------------------------------------------ */

export const MAX_WHYS = 7
export const WHY_STATUSES = ['Open', 'Complete'] as const
export type WhyStatus = (typeof WHY_STATUSES)[number]

export interface FiveWhys {
  id: string
  problem: string
  whys: string[]
  rootCause: string
  countermeasure: string
  owner: string
  status: WhyStatus
  created: string
}

export function newFiveWhys(problem: string, idValue: string, today: string): FiveWhys {
  return { id: idValue, problem: problem.trim(), whys: [''], rootCause: '', countermeasure: '', owner: '', status: 'Open', created: today }
}

export function addWhy(whys: readonly string[]): string[] {
  return whys.length >= MAX_WHYS ? [...whys] : [...whys, '']
}

/** Remove a why level; at least one level always remains. */
export function removeWhy(whys: readonly string[], index: number): string[] {
  if (whys.length <= 1) return [...whys]
  return whys.filter((_, i) => i !== index)
}

export function setWhy(whys: readonly string[], index: number, text: string): string[] {
  return whys.map((w, i) => (i === index ? text : w))
}

/** Reasons an analysis cannot be marked complete (empty array = OK). */
export function whysCompletionErrors(a: Pick<FiveWhys, 'problem' | 'whys' | 'rootCause'>): string[] {
  const errs: string[] = []
  if (!a.problem.trim()) errs.push('Problem statement is required.')
  if (!a.whys.some((w) => w.trim())) errs.push('Answer at least one "Why?".')
  if (!a.rootCause.trim()) errs.push('Root cause must be filled in before marking complete.')
  return errs
}

export function completeWhys(a: FiveWhys): { ok: boolean; errors: string[]; value: FiveWhys } {
  const errors = whysCompletionErrors(a)
  return errors.length ? { ok: false, errors, value: a } : { ok: true, errors, value: { ...a, status: 'Complete' } }
}

export function sanitizeWhys(raw: unknown): FiveWhys[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(isObj).map((a, i) => {
    const whys = Array.isArray(a.whys) ? a.whys.map(str).slice(0, MAX_WHYS) : []
    return {
      id: id(a.id, i, 'why'), problem: str(a.problem), whys: whys.length ? whys : [''], rootCause: str(a.rootCause),
      countermeasure: str(a.countermeasure), owner: str(a.owner), status: oneOf(a.status, WHY_STATUSES, 'Open'), created: str(a.created),
    }
  })
}

/* ------------------------------------------------------------------ */
/* Fishbone (Ishikawa)                                                 */
/* ------------------------------------------------------------------ */

export const CATEGORIES = [
  { id: 'man', label: 'Man' },
  { id: 'machine', label: 'Machine' },
  { id: 'method', label: 'Method' },
  { id: 'material', label: 'Material' },
  { id: 'measurement', label: 'Measurement' },
  { id: 'environment', label: 'Environment (Mother Nature)' },
] as const
export type CategoryId = (typeof CATEGORIES)[number]['id']
const CATEGORY_IDS = CATEGORIES.map((c) => c.id) as readonly CategoryId[]

export interface FishCause {
  id: string
  category: CategoryId
  text: string
  likely: boolean
}

export interface Fishbone {
  id: string
  effect: string
  causes: FishCause[]
  created: string
}

export function addCause(fb: Fishbone, category: CategoryId, text: string, idValue: string): Fishbone {
  const t = text.trim()
  if (!t) return fb
  return { ...fb, causes: [...fb.causes, { id: idValue, category, text: t, likely: false }] }
}
export function removeCause(fb: Fishbone, causeId: string): Fishbone {
  return { ...fb, causes: fb.causes.filter((c) => c.id !== causeId) }
}
export function toggleLikely(fb: Fishbone, causeId: string): Fishbone {
  return { ...fb, causes: fb.causes.map((c) => (c.id === causeId ? { ...c, likely: !c.likely } : c)) }
}
export function causesByCategory(fb: Fishbone): Record<CategoryId, FishCause[]> {
  const out = Object.fromEntries(CATEGORY_IDS.map((c) => [c, [] as FishCause[]])) as Record<CategoryId, FishCause[]>
  for (const c of fb.causes) out[c.category].push(c)
  return out
}

export function sanitizeFishbones(raw: unknown): Fishbone[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(isObj).map((f, i) => ({
    id: id(f.id, i, 'fb'),
    effect: str(f.effect),
    created: str(f.created),
    causes: (Array.isArray(f.causes) ? f.causes : []).filter(isObj).map((c, j) => ({
      id: id(c.id, j, `fb${i}-c`), category: oneOf(c.category, CATEGORY_IDS, 'man'), text: str(c.text), likely: c.likely === true,
    })),
  }))
}

/** Truncate for the diagram; the full text is still exposed via <title> and the list. */
export function truncate(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, Math.max(1, max - 1))}…`
}

/** Greedy word wrap into at most `maxLines` lines of `width` characters. */
export function wrapText(s: string, width: number, maxLines: number): string[] {
  const words = s.trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (next.length <= width || !cur) cur = next
    else {
      lines.push(cur)
      cur = w
    }
  }
  if (cur) lines.push(cur)
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    kept[maxLines - 1] = truncate(`${kept[maxLines - 1]} ${lines.slice(maxLines).join(' ')}`, width)
    return kept.map((l) => truncate(l, width))
  }
  return lines.map((l) => truncate(l, width))
}

export interface BoneLayout {
  category: CategoryId
  label: string
  x1: number; y1: number; x2: number; y2: number
  labelX: number; labelY: number
  /** `lines` is the cause wrapped to at most two lines for drawing; `full` is the untruncated text (tooltip). */
  causes: { id: string; text: string; lines: string[]; full: string; likely: boolean; x: number; y: number }[]
  more: number
}
export interface FishboneLayout {
  width: number
  height: number
  spine: { x1: number; y1: number; x2: number; y2: number }
  head: { x: number; y: number; w: number; h: number; lines: string[] }
  bones: BoneLayout[]
}

export const MAX_CAUSES_DRAWN = 5
/** Characters per drawn cause line (two lines max) — sized for the 12px SVG cause text. */
export const CAUSE_WRAP = 22

/**
 * Geometry for the inline SVG: a horizontal spine into the effect "head" on the right,
 * three bones angled down onto the spine from above and three angled up from below.
 * Causes sit at evenly spaced points along each bone with text to their left.
 */
export function fishboneLayout(fb: Fishbone): FishboneLayout {
  const width = 1000
  const height = 440
  const spineY = 220
  const headX = 810
  const grouped = causesByCategory(fb)
  const joins = [310, 540, 770]
  const run = 150 // horizontal distance a bone covers
  const bones: BoneLayout[] = CATEGORIES.map((cat, idx) => {
    const top = idx < 3
    const jx = joins[idx % 3]
    const x1 = jx - run
    const y1 = top ? 44 : height - 44
    const list = grouped[cat.id]
    const drawn = list.slice(0, MAX_CAUSES_DRAWN)
    const causes = drawn.map((c, k) => {
      const t = (k + 1) / (drawn.length + 1)
      return {
        id: c.id, full: c.text, likely: c.likely, text: truncate(c.text, 24), lines: wrapText(c.text, CAUSE_WRAP, 2),
        x: x1 + (jx - x1) * t, y: y1 + (spineY - y1) * t,
      }
    })
    return {
      category: cat.id, label: cat.label,
      x1, y1, x2: jx, y2: spineY, labelX: x1, labelY: top ? y1 - 12 : y1 + 22,
      causes, more: list.length - drawn.length,
    }
  })
  return {
    width, height,
    spine: { x1: 30, y1: spineY, x2: headX, y2: spineY },
    head: { x: headX, y: spineY - 55, w: 175, h: 110, lines: wrapText(fb.effect || 'Effect', 20, 4) },
    bones,
  }
}

/* ------------------------------------------------------------------ */
/* 8D report                                                           */
/* ------------------------------------------------------------------ */

export const DISCIPLINES = [
  { key: 'D0', title: 'Plan & emergency response', hint: 'Symptom, emergency response actions, is an 8D warranted?' },
  { key: 'D1', title: 'Team', hint: 'Champion, leader and cross-functional members.' },
  { key: 'D2', title: 'Problem description', hint: '5W2H; IS / IS NOT analysis.' },
  { key: 'D3', title: 'Interim containment', hint: 'Protect the customer: sort, quarantine, verify effectiveness.' },
  { key: 'D4', title: 'Root cause & escape point', hint: 'Occurrence and non-detection root causes, verified.' },
  { key: 'D5', title: 'Permanent corrective actions', hint: 'Chosen PCAs and evidence they will work.' },
  { key: 'D6', title: 'Implement & validate PCAs', hint: 'Implementation, removal of containment, validation data.' },
  { key: 'D7', title: 'Prevent recurrence', hint: 'Update PFMEA, control plan, standards, lessons learned.' },
  { key: 'D8', title: 'Recognize the team', hint: 'Closure and team recognition.' },
] as const
export type DisciplineKey = (typeof DISCIPLINES)[number]['key']
const DISCIPLINE_KEYS = DISCIPLINES.map((d) => d.key) as readonly DisciplineKey[]

export const DISCIPLINE_STATUSES = ['Not started', 'In progress', 'Complete'] as const
export type DisciplineStatus = (typeof DISCIPLINE_STATUSES)[number]
export const REPORT_STATUSES = ['Open', 'Closed'] as const
export type ReportStatus = (typeof REPORT_STATUSES)[number]

export interface Discipline {
  text: string
  status: DisciplineStatus
}

export interface EightD {
  id: string
  title: string
  opened: string
  target: string
  closed: string
  status: ReportStatus
  /** D2 IS / IS NOT analysis. */
  is: string
  isNot: string
  disciplines: Record<DisciplineKey, Discipline>
}

export function newEightD(title: string, idValue: string, today: string): EightD {
  const disciplines = Object.fromEntries(DISCIPLINE_KEYS.map((k) => [k, { text: '', status: 'Not started' }])) as Record<DisciplineKey, Discipline>
  return { id: idValue, title: title.trim(), opened: today, target: '', closed: '', status: 'Open', is: '', isNot: '', disciplines }
}

export function completedDisciplines(r: EightD): number {
  return DISCIPLINE_KEYS.filter((k) => r.disciplines[k]?.status === 'Complete').length
}

/** Progress as a fraction 0..1 = completed disciplines / 9. */
export function eightDProgress(r: EightD): number {
  return completedDisciplines(r) / DISCIPLINE_KEYS.length
}

export function eightDCloseErrors(r: EightD): string[] {
  const errs: string[] = []
  const missing = DISCIPLINE_KEYS.filter((k) => r.disciplines[k]?.status !== 'Complete')
  if (missing.length) errs.push(`All disciplines must be complete before closing (missing: ${missing.join(', ')}).`)
  if (!r.title.trim()) errs.push('Report title is required.')
  return errs
}

export function closeEightD(r: EightD, today: string): { ok: boolean; errors: string[]; value: EightD } {
  const errors = eightDCloseErrors(r)
  return errors.length ? { ok: false, errors, value: r } : { ok: true, errors, value: { ...r, status: 'Closed', closed: today } }
}

export function reopenEightD(r: EightD): EightD {
  return { ...r, status: 'Open', closed: '' }
}

export function setDiscipline(r: EightD, key: DisciplineKey, patch: Partial<Discipline>): EightD {
  return { ...r, disciplines: { ...r.disciplines, [key]: { ...r.disciplines[key], ...patch } } }
}

export function sanitizeEightDs(raw: unknown): EightD[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(isObj).map((r, i) => {
    const ds = isObj(r.disciplines) ? r.disciplines : {}
    const disciplines = Object.fromEntries(
      DISCIPLINE_KEYS.map((k) => {
        const d = isObj(ds[k]) ? ds[k] : {}
        return [k, { text: str(d.text), status: oneOf(d.status, DISCIPLINE_STATUSES, 'Not started') }]
      }),
    ) as Record<DisciplineKey, Discipline>
    return {
      id: id(r.id, i, '8d'), title: str(r.title), opened: str(r.opened), target: str(r.target), closed: str(r.closed),
      status: oneOf(r.status, REPORT_STATUSES, 'Open'), is: str(r.is), isNot: str(r.isNot), disciplines,
    }
  })
}

/* ------------------------------------------------------------------ */
/* Misc                                                                */
/* ------------------------------------------------------------------ */

export function todayIso(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

export const AP_TONE: Record<ActionPriority, 'bad' | 'warn' | 'good'> = { H: 'bad', M: 'warn', L: 'good' }
