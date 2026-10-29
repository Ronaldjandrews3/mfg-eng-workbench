/** Persisted input shapes and defaults. Inputs are kept as the raw strings the user typed. */
import { parseNum, type OeeInput, type TaktInput } from './lib'

export const KEYS = {
  tab: 'calculators.tab',
  takt: 'calculators.takt',
  oee: 'calculators.oee',
  stack: 'calculators.stack',
  balance: 'calculators.balance',
  units: 'calculators.units',
} as const

export type TabId = 'takt' | 'oee' | 'stack' | 'balance' | 'units'

export interface TaktState {
  shiftMinutes: string
  breakMinutes: string
  shiftsPerDay: string
  demandPerDay: string
  workContentSec: string
  stationsAvailable: string
}
export const DEFAULT_TAKT: TaktState = {
  shiftMinutes: '480',
  breakMinutes: '30',
  shiftsPerDay: '2',
  demandPerDay: '900',
  workContentSec: '170',
  stationsAvailable: '3',
}

export interface OeeState {
  plannedMin: string
  downtimeMin: string
  idealCycleSec: string
  totalCount: string
  goodCount: string
}
export const DEFAULT_OEE: OeeState = {
  plannedMin: '420',
  downtimeMin: '47',
  idealCycleSec: '1',
  totalCount: '19271',
  goodCount: '18848',
}

export interface StackRow {
  id: string
  name: string
  nominal: string
  plus: string
  minus: string
  direction: '1' | '-1'
}
export interface StackState {
  rows: StackRow[]
  lsl: string
  usl: string
}
export const DEFAULT_STACK: StackState = {
  rows: [
    { id: 'd1', name: 'Housing bore depth', nominal: '50', plus: '0.1', minus: '0.1', direction: '1' },
    { id: 'd2', name: 'Bearing width', nominal: '20', plus: '0.05', minus: '0.15', direction: '-1' },
    { id: 'd3', name: 'Shaft shoulder', nominal: '29.5', plus: '0.2', minus: '0', direction: '-1' },
  ],
  lsl: '0.1',
  usl: '0.8',
}

export interface TaskRow {
  id: string
  name: string
  time: string
}
export interface BalanceState {
  takt: string
  tasks: TaskRow[]
}
export const DEFAULT_BALANCE: BalanceState = {
  takt: '60',
  tasks: [
    { id: 't1', name: 'Load housing', time: '30' },
    { id: 't2', name: 'Press bearing', time: '25' },
    { id: 't3', name: 'Insert shaft', time: '20' },
    { id: 't4', name: 'Torque cover', time: '40' },
    { id: 't5', name: 'Leak test', time: '15' },
    { id: 't6', name: 'Label & pack', time: '50' },
  ],
}

export interface UnitsState {
  category: string
  value: string
  from: string
}
export const DEFAULT_UNITS: UnitsState = { category: 'length', value: '1', from: 'in' }

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

/** A persisted text field: strings pass through, finite numbers are stringified, anything else → fallback. */
function text(v: unknown, fallback: string): string {
  if (typeof v === 'string') return v
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return fallback
}

/**
 * Merge a possibly stale/partial/corrupt stored object over defaults so old shapes never crash the UI.
 * Only keys present in `defaults` are kept; a value whose type differs from the default's falls back to
 * the default (a finite number where a string is expected is stringified).
 */
export function withDefaults<T extends object>(stored: unknown, defaults: T): T {
  if (!isRecord(stored)) return defaults
  const out: Record<string, unknown> = { ...(defaults as Record<string, unknown>) }
  for (const [k, def] of Object.entries(defaults as Record<string, unknown>)) {
    const v = stored[k]
    if (typeof def === 'string') out[k] = text(v, def)
    else if (Array.isArray(def)) out[k] = Array.isArray(v) ? v : def
    else if (def !== null && typeof def === 'object') out[k] = isRecord(v) ? v : def
    else if (typeof v === typeof def) out[k] = v
  }
  return out as unknown as T
}

/** Give each row a usable, unique id (missing/duplicate ids would break React keys and per-row edits). */
function uniqueId(v: unknown, index: number, seen: Set<string>, prefix: string): string {
  let id = typeof v === 'string' && v !== '' ? v : `${prefix}${index + 1}`
  while (seen.has(id)) id = `${id}-${index + 1}`
  seen.add(id)
  return id
}

/** Stored stack-up state → always-valid StackState. Non-object rows are dropped; missing fields get defaults. */
export function sanitizeStack(stored: unknown): StackState {
  if (!isRecord(stored)) return DEFAULT_STACK
  const seen = new Set<string>()
  const rows: StackRow[] = Array.isArray(stored.rows)
    ? stored.rows.filter(isRecord).map((r, i) => ({
        id: uniqueId(r.id, i, seen, 'row-'),
        name: text(r.name, ''),
        nominal: text(r.nominal, ''),
        plus: text(r.plus, '0'),
        minus: text(r.minus, '0'),
        direction: r.direction === '-1' || r.direction === -1 ? '-1' : '1',
      }))
    : DEFAULT_STACK.rows
  return { rows, lsl: text(stored.lsl, DEFAULT_STACK.lsl), usl: text(stored.usl, DEFAULT_STACK.usl) }
}

/** Stored line-balance state → always-valid BalanceState. Non-object tasks are dropped; missing fields get defaults. */
export function sanitizeBalance(stored: unknown): BalanceState {
  if (!isRecord(stored)) return DEFAULT_BALANCE
  const seen = new Set<string>()
  const tasks: TaskRow[] = Array.isArray(stored.tasks)
    ? stored.tasks.filter(isRecord).map((t, i) => ({ id: uniqueId(t.id, i, seen, 'task-'), name: text(t.name, ''), time: text(t.time, '') }))
    : DEFAULT_BALANCE.tasks
  return { takt: text(stored.takt, DEFAULT_BALANCE.takt), tasks }
}

export const TAB_IDS: readonly TabId[] = ['takt', 'oee', 'stack', 'balance', 'units']

/** Stored active tab → a known tab id (anything else → 'takt'). */
export function sanitizeTab(stored: unknown): TabId {
  return TAB_IDS.find((t) => t === stored) ?? 'takt'
}

export function taktInputFromState(s: TaktState): TaktInput {
  return {
    shiftMinutes: parseNum(s.shiftMinutes),
    breakMinutes: parseNum(s.breakMinutes),
    shiftsPerDay: parseNum(s.shiftsPerDay),
    demandPerDay: parseNum(s.demandPerDay),
    workContentSec: parseNum(s.workContentSec),
    stationsAvailable: parseNum(s.stationsAvailable),
  }
}

export function oeeInputFromState(s: OeeState): OeeInput {
  return {
    plannedMin: parseNum(s.plannedMin),
    downtimeMin: parseNum(s.downtimeMin),
    idealCycleSec: parseNum(s.idealCycleSec),
    totalCount: parseNum(s.totalCount),
    goodCount: parseNum(s.goodCount),
  }
}
