/**
 * Pure domain logic for the Changes & Handover module.
 * No React, no storage, no implicit clock: anything time-dependent takes `now: Date`.
 */

// ---------------------------------------------------------------------------
// Storage keys (auto-prefixed by lib/storage)
// ---------------------------------------------------------------------------
export const KEYS = {
  ecns: 'changes.ecns',
  ecnCounters: 'changes.ecnCounters',
  handovers: 'changes.handovers',
  actions: 'changes.actions',
} as const

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------
const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** Calendar date of `d` in the *local* time zone as YYYY-MM-DD (never via toISOString, which is UTC). */
export function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** True for a well-formed YYYY-MM-DD string naming a real calendar date. */
export function isDateKey(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
}

// ---------------------------------------------------------------------------
// Engineering Change Notices
// ---------------------------------------------------------------------------
export const ECN_STATUSES = ['Draft', 'Submitted', 'Under review', 'Approved', 'Rejected', 'Implemented', 'Closed'] as const
export type EcnStatus = (typeof ECN_STATUSES)[number]

export const ECN_REASONS = ['Cost', 'Quality', 'Safety', 'Customer request', 'Supplier change', 'Process improvement'] as const
export type EcnReason = (typeof ECN_REASONS)[number]

export const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'] as const
export type Priority = (typeof PRIORITIES)[number]

export const AFFECTED_DOCS = ['Drawing', 'PFMEA', 'Control Plan', 'Work Instruction', 'PPAP', 'Tooling', 'Gauge/Fixture', 'Program/NC code'] as const
export type AffectedDoc = (typeof AFFECTED_DOCS)[number]

export interface EcnHistoryEntry {
  at: string // ISO timestamp
  from: EcnStatus | null // null = created
  to: EcnStatus
  comment?: string
}

export interface Ecn {
  id: string
  number: string // ECN-YYYY-NNN
  title: string
  partNumbers: string[]
  revFrom: string
  revTo: string
  reason: EcnReason
  description: string
  affectedDocs: AffectedDoc[]
  requester: string
  priority: Priority
  effectivity: 'date' | 'use-up'
  effectiveDate: string // YYYY-MM-DD when effectivity === 'date'
  status: EcnStatus
  history: EcnHistoryEntry[]
  createdAt: string
}

/** Editable fields of an ECN (everything except identity, numbering and workflow state). */
export type EcnDraft = Omit<Ecn, 'id' | 'number' | 'status' | 'history' | 'createdAt'>

export function toDraft(e: Ecn): EcnDraft {
  const { title, partNumbers, revFrom, revTo, reason, description, affectedDocs, requester, priority, effectivity, effectiveDate } = e
  return { title, partNumbers, revFrom, revTo, reason, description, affectedDocs, requester, priority, effectivity, effectiveDate }
}

/**
 * The workflow. Draft → Submitted → Under review → Approved | Rejected; Approved → Implemented → Closed.
 * A rejected request can only be closed out (it is not implemented).
 */
const TRANSITIONS: Record<EcnStatus, readonly EcnStatus[]> = {
  Draft: ['Submitted'],
  Submitted: ['Under review'],
  'Under review': ['Approved', 'Rejected'],
  Approved: ['Implemented'],
  Rejected: ['Closed'],
  Implemented: ['Closed'],
  Closed: [],
}

export function nextStatuses(status: EcnStatus): readonly EcnStatus[] {
  return TRANSITIONS[status] ?? []
}

export function canTransition(from: EcnStatus, to: EcnStatus): boolean {
  return nextStatuses(from).includes(to)
}

export function requiresComment(to: EcnStatus): boolean {
  return to === 'Rejected'
}

/** Returns a new ECN in status `to` with a history entry appended. Throws on an illegal move or a rejection without a comment. */
export function transitionEcn(ecn: Ecn, to: EcnStatus, now: Date, comment?: string): Ecn {
  if (!canTransition(ecn.status, to)) throw new Error(`Cannot move ${ecn.number} from ${ecn.status} to ${to}`)
  const note = comment?.trim() ?? ''
  if (requiresComment(to) && !note) throw new Error('A comment is required to reject a change')
  const entry: EcnHistoryEntry = { at: now.toISOString(), from: ecn.status, to, ...(note ? { comment: note } : {}) }
  return { ...ecn, status: to, history: [...ecn.history, entry] }
}

/** Highest sequence ever issued per year, e.g. { "2026": 12 }. Kept separately so deleted numbers are never reused. */
export type EcnCounters = Record<string, number>

const ECN_NUMBER_RE = /^ECN-(\d{4})-(\d{3,})$/

export function parseEcnNumber(number: string): { year: number; seq: number } | null {
  const m = ECN_NUMBER_RE.exec(number)
  return m ? { year: Number(m[1]), seq: Number(m[2]) } : null
}

export function formatEcnNumber(year: number, seq: number): string {
  return `ECN-${year}-${pad(seq, 3)}`
}

/** Fold the numbers of `ecns` into `counters` (so a lost/corrupt counter can never cause a duplicate). */
export function mergeCounters(counters: EcnCounters, ecns: ReadonlyArray<Pick<Ecn, 'number'>>): EcnCounters {
  const out: EcnCounters = { ...counters }
  for (const e of ecns) {
    const p = parseEcnNumber(e.number)
    if (p && p.seq > (out[p.year] ?? 0)) out[p.year] = p.seq
  }
  return out
}

/**
 * Issue the next ECN number for `now`'s local year. The sequence restarts at 001 each year and is
 * max(counter, highest existing) + 1, so numbers freed by deletion are never handed out again.
 */
export function issueEcnNumber(counters: EcnCounters, existing: ReadonlyArray<Pick<Ecn, 'number'>>, now: Date): { number: string; counters: EcnCounters } {
  const year = now.getFullYear()
  const merged = mergeCounters(counters, existing)
  const seq = (merged[year] ?? 0) + 1
  return { number: formatEcnNumber(year, seq), counters: { ...merged, [year]: seq } }
}

export function createEcn(draft: EcnDraft, counters: EcnCounters, existing: readonly Ecn[], now: Date, id: string): { ecn: Ecn; counters: EcnCounters } {
  const issued = issueEcnNumber(counters, existing, now)
  const at = now.toISOString()
  const ecn: Ecn = {
    ...draft,
    id,
    number: issued.number,
    status: 'Draft',
    history: [{ at, from: null, to: 'Draft', comment: 'Created' }],
    createdAt: at,
  }
  return { ecn, counters: issued.counters }
}

/** Remove an ECN while remembering its number in the counters. */
export function deleteEcn(ecns: readonly Ecn[], counters: EcnCounters, id: string): { ecns: Ecn[]; counters: EcnCounters } {
  return { ecns: ecns.filter((e) => e.id !== id), counters: mergeCounters(counters, ecns) }
}

export function isEcnOpen(e: Pick<Ecn, 'status'>): boolean {
  return e.status !== 'Closed' && e.status !== 'Rejected'
}

export interface EcnFilter {
  query: string
  status: EcnStatus | 'All'
  priority: Priority | 'All'
}

export function filterEcns(ecns: readonly Ecn[], f: EcnFilter): Ecn[] {
  const q = f.query.trim().toLowerCase()
  return ecns.filter((e) => {
    if (f.status !== 'All' && e.status !== f.status) return false
    if (f.priority !== 'All' && e.priority !== f.priority) return false
    if (!q) return true
    return [e.number, e.title, e.description, e.requester, e.reason, ...e.partNumbers].some((s) => s.toLowerCase().includes(q))
  })
}

/** Parse "PN-1, PN-2; PN-3" into trimmed, de-duplicated part numbers. */
export function parsePartNumbers(text: string): string[] {
  return [...new Set(text.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean))]
}

export function describeEffectivity(e: Pick<Ecn, 'effectivity' | 'effectiveDate'>): string {
  return e.effectivity === 'use-up' ? 'Use up existing stock' : e.effectiveDate || '—'
}

export function ecnCsvRows(ecns: readonly Ecn[]) {
  return ecns.map((e) => ({
    Number: e.number,
    Title: e.title,
    Status: e.status,
    Priority: e.priority,
    Reason: e.reason,
    'Part numbers': e.partNumbers.join('; '),
    'Rev from': e.revFrom,
    'Rev to': e.revTo,
    Requester: e.requester,
    Effectivity: describeEffectivity(e),
    'Affected documents': e.affectedDocs.join('; '),
    Description: e.description,
    Created: e.createdAt,
  }))
}

export function seedEcns(now: Date): { ecns: Ecn[]; counters: EcnCounters } {
  const y = now.getFullYear()
  const at = (month: number, day: number) => new Date(y, month - 1, day, 9, 0).toISOString()
  const hist = (...steps: Array<[EcnStatus | null, EcnStatus, string, string?]>): EcnHistoryEntry[] =>
    steps.map(([from, to, iso, comment]) => ({ at: iso, from, to, ...(comment ? { comment } : {}) }))
  const ecns: Ecn[] = [
    {
      id: 'seed-ecn-1',
      number: formatEcnNumber(y, 1),
      title: 'Change bracket material to HSLA 350',
      partNumbers: ['BRK-2210'],
      revFrom: 'C',
      revTo: 'D',
      reason: 'Cost',
      description: 'Supplier offers HSLA 350 at lower cost with equivalent yield strength. Requires drawing and PPAP update.',
      affectedDocs: ['Drawing', 'PPAP', 'Control Plan'],
      requester: 'J. Patel',
      priority: 'Medium',
      effectivity: 'use-up',
      effectiveDate: '',
      status: 'Under review',
      history: hist([null, 'Draft', at(1, 8), 'Created'], ['Draft', 'Submitted', at(1, 9)], ['Submitted', 'Under review', at(1, 12)]),
      createdAt: at(1, 8),
    },
    {
      id: 'seed-ecn-2',
      number: formatEcnNumber(y, 2),
      title: 'Add guard interlock to press P-14 load station',
      partNumbers: ['FIX-0451'],
      revFrom: 'A',
      revTo: 'B',
      reason: 'Safety',
      description: 'Near-miss at load station. Add light curtain interlock and update work instruction.',
      affectedDocs: ['Work Instruction', 'PFMEA', 'Gauge/Fixture'],
      requester: 'M. Okafor',
      priority: 'Critical',
      effectivity: 'date',
      effectiveDate: `${y}-02-15`,
      status: 'Approved',
      history: hist(
        [null, 'Draft', at(2, 1), 'Created'],
        ['Draft', 'Submitted', at(2, 1)],
        ['Submitted', 'Under review', at(2, 2)],
        ['Under review', 'Approved', at(2, 3), 'Approved by safety committee'],
      ),
      createdAt: at(2, 1),
    },
    {
      id: 'seed-ecn-3',
      number: formatEcnNumber(y, 3),
      title: 'Tighten bore tolerance on housing per customer request',
      partNumbers: ['HSG-7730', 'HSG-7731'],
      revFrom: 'F',
      revTo: 'G',
      reason: 'Customer request',
      description: 'Customer requests Ø22.000 +0.013/-0 (was +0.021/-0). Needs capability study before approval.',
      affectedDocs: ['Drawing', 'Control Plan', 'Program/NC code'],
      requester: 'S. Lindqvist',
      priority: 'High',
      effectivity: 'date',
      effectiveDate: '',
      status: 'Draft',
      history: hist([null, 'Draft', at(3, 2), 'Created']),
      createdAt: at(3, 2),
    },
  ]
  return { ecns, counters: { [y]: 3 } }
}

// ---------------------------------------------------------------------------
// Shift handover
// ---------------------------------------------------------------------------
export const SHIFTS = [
  { value: 'A', label: 'A — Day' },
  { value: 'B', label: 'B — Swing' },
  { value: 'C', label: 'C — Night' },
] as const
export type Shift = (typeof SHIFTS)[number]['value']

export const EQUIPMENT_STATUSES = ['Running', 'Degraded', 'Down'] as const
export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number]

export interface EquipmentState {
  machine: string
  status: EquipmentStatus
  note: string
}

export interface Handover {
  id: string
  date: string // YYYY-MM-DD
  shift: Shift
  line: string
  author: string
  safetyFlag: boolean
  safetyNotes: string
  qualityIssues: string
  produced: number | null
  target: number | null
  equipment: EquipmentState[]
  openIssues: string[]
  nextShiftNotes: string
  createdAt: string
}

/** Production attainment as a fraction (0.95 = 95 %). Null when it can't be computed (no/zero target, missing count). */
export function attainment(produced: number | null | undefined, target: number | null | undefined): number | null {
  if (produced === null || produced === undefined || target === null || target === undefined) return null
  if (!Number.isFinite(produced) || !Number.isFinite(target) || target <= 0 || produced < 0) return null
  return produced / target
}

const SHIFT_ORDER: Record<string, number> = { A: 0, B: 1, C: 2 }

/** Newest first: by date, then shift (C after B after A on the same day), then creation time. */
export function compareHandoversNewestFirst(a: Handover, b: Handover): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1
  const s = (SHIFT_ORDER[b.shift] ?? 0) - (SHIFT_ORDER[a.shift] ?? 0)
  if (s !== 0) return s
  return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0
}

export function sortHandovers(list: readonly Handover[]): Handover[] {
  return [...list].sort(compareHandoversNewestFirst)
}

export const normalizeLine = (line: string) => line.trim().toLowerCase()

export function latestHandoverForLine(list: readonly Handover[], line: string): Handover | null {
  const key = normalizeLine(line)
  if (!key) return null
  return sortHandovers(list.filter((h) => normalizeLine(h.line) === key))[0] ?? null
}

/** Open issues to carry into the next handover for `line` (from that line's most recent handover only). */
export function carryOverIssues(list: readonly Handover[], line: string): string[] {
  return [...(latestHandoverForLine(list, line)?.openIssues ?? [])]
}

/** Machines from the previous handover of the same line, keeping status but clearing notes for Running machines. */
export function carryOverEquipment(list: readonly Handover[], line: string): EquipmentState[] {
  return (latestHandoverForLine(list, line)?.equipment ?? []).map((e) => ({ ...e, note: e.status === 'Running' ? '' : e.note }))
}

export function linesOf(list: readonly Handover[]): string[] {
  const seen = new Map<string, string>()
  for (const h of list) if (h.line.trim() && !seen.has(normalizeLine(h.line))) seen.set(normalizeLine(h.line), h.line.trim())
  return [...seen.values()].sort((a, b) => a.localeCompare(b))
}

/** One issue per non-blank line. */
export function parseLines(text: string): string[] {
  return text.split('\n').map((s) => s.trim()).filter(Boolean)
}

export function parseCount(text: string): number | null {
  if (text.trim() === '') return null
  const n = Number(text)
  return Number.isFinite(n) ? n : null
}

// ---------------------------------------------------------------------------
// Action items
// ---------------------------------------------------------------------------
export const ACTION_SOURCES = ['ECN', 'Handover', 'Meeting', 'Other'] as const
export type ActionSource = (typeof ACTION_SOURCES)[number]

export interface ActionItem {
  id: string
  title: string
  owner: string
  due: string // YYYY-MM-DD or '' for no due date
  source: ActionSource
  ecnNumber: string // '' when not linked
  status: 'Open' | 'Done'
  createdAt: string
  doneAt?: string
}

/**
 * Overdue rule: an item is overdue when it is not Done, has a valid due date, and that due date is
 * strictly before *today's local calendar date* (from `now`). Comparison is on YYYY-MM-DD strings,
 * so time of day and UTC offsets never matter: an item due today is not overdue at 23:59 local time.
 */
export function isOverdue(item: Pick<ActionItem, 'status' | 'due'>, now: Date): boolean {
  if (item.status === 'Done' || !isDateKey(item.due)) return false
  return item.due < localDateKey(now)
}

export function isDueToday(item: Pick<ActionItem, 'status' | 'due'>, now: Date): boolean {
  return item.status !== 'Done' && item.due === localDateKey(now)
}

/** Open items first, each group by due date ascending (no due date last), then title. */
export function sortActions(items: readonly ActionItem[]): ActionItem[] {
  return [...items].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'Open' ? -1 : 1
    const ad = isDateKey(a.due) ? a.due : '9999-99-99'
    const bd = isDateKey(b.due) ? b.due : '9999-99-99'
    if (ad !== bd) return ad < bd ? -1 : 1
    return a.title.localeCompare(b.title)
  })
}

export function markDone(item: ActionItem, now: Date): ActionItem {
  return { ...item, status: 'Done', doneAt: now.toISOString() }
}

export function reopen(item: ActionItem): ActionItem {
  return { ...item, status: 'Open', doneAt: undefined }
}

// ---------------------------------------------------------------------------
// Sanitisers: storage may be missing, hand-edited or corrupt. Never throw; drop what can't be repaired.
// ---------------------------------------------------------------------------
type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
function oneOf<T extends string>(v: unknown, allowed: readonly T[], d: T): T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : d
}
const strArr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

export function sanitizeEcns(raw: unknown): Ecn[] {
  if (!Array.isArray(raw)) return []
  const out: Ecn[] = []
  for (const r of raw) {
    if (!isObj(r) || typeof r.id !== 'string' || typeof r.number !== 'string') continue
    const status = oneOf(r.status, ECN_STATUSES, 'Draft')
    const history = Array.isArray(r.history)
      ? r.history.filter(isObj).map((h) => ({
          at: str(h.at),
          from: h.from === null ? null : oneOf(h.from, ECN_STATUSES, 'Draft'),
          to: oneOf(h.to, ECN_STATUSES, 'Draft'),
          ...(typeof h.comment === 'string' && h.comment ? { comment: h.comment } : {}),
        }))
      : []
    out.push({
      id: r.id,
      number: r.number,
      title: str(r.title),
      partNumbers: strArr(r.partNumbers),
      revFrom: str(r.revFrom),
      revTo: str(r.revTo),
      reason: oneOf(r.reason, ECN_REASONS, 'Process improvement'),
      description: str(r.description),
      affectedDocs: strArr(r.affectedDocs).filter((d): d is AffectedDoc => (AFFECTED_DOCS as readonly string[]).includes(d)),
      requester: str(r.requester),
      priority: oneOf(r.priority, PRIORITIES, 'Medium'),
      effectivity: r.effectivity === 'use-up' ? 'use-up' : 'date',
      effectiveDate: str(r.effectiveDate),
      status,
      history,
      createdAt: str(r.createdAt),
    })
  }
  return out
}

export function sanitizeCounters(raw: unknown): EcnCounters {
  if (!isObj(raw)) return {}
  const out: EcnCounters = {}
  for (const [k, v] of Object.entries(raw)) if (/^\d{4}$/.test(k) && typeof v === 'number' && Number.isInteger(v) && v > 0) out[k] = v
  return out
}

export function sanitizeHandovers(raw: unknown): Handover[] {
  if (!Array.isArray(raw)) return []
  const out: Handover[] = []
  for (const r of raw) {
    if (!isObj(r) || typeof r.id !== 'string') continue
    out.push({
      id: r.id,
      date: str(r.date),
      shift: oneOf(r.shift, ['A', 'B', 'C'] as const, 'A'),
      line: str(r.line),
      author: str(r.author),
      safetyFlag: r.safetyFlag === true,
      safetyNotes: str(r.safetyNotes),
      qualityIssues: str(r.qualityIssues),
      produced: num(r.produced),
      target: num(r.target),
      equipment: Array.isArray(r.equipment)
        ? r.equipment.filter(isObj).map((e) => ({ machine: str(e.machine), status: oneOf(e.status, EQUIPMENT_STATUSES, 'Running'), note: str(e.note) }))
        : [],
      openIssues: strArr(r.openIssues),
      nextShiftNotes: str(r.nextShiftNotes),
      createdAt: str(r.createdAt),
    })
  }
  return out
}

export function sanitizeActions(raw: unknown): ActionItem[] {
  if (!Array.isArray(raw)) return []
  const out: ActionItem[] = []
  for (const r of raw) {
    if (!isObj(r) || typeof r.id !== 'string') continue
    out.push({
      id: r.id,
      title: str(r.title),
      owner: str(r.owner),
      due: str(r.due),
      source: oneOf(r.source, ACTION_SOURCES, 'Other'),
      ecnNumber: str(r.ecnNumber),
      status: r.status === 'Done' ? 'Done' : 'Open',
      createdAt: str(r.createdAt),
      ...(typeof r.doneAt === 'string' ? { doneAt: r.doneAt } : {}),
    })
  }
  return out
}
