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

/** Merge a possibly stale/partial stored object over defaults so old shapes never crash the UI. */
export function withDefaults<T extends object>(stored: unknown, defaults: T): T {
  if (stored === null || typeof stored !== 'object' || Array.isArray(stored)) return defaults
  return { ...defaults, ...(stored as Partial<T>) }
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
