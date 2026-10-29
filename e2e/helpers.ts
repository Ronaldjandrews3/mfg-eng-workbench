import { expect, type Locator, type Page } from '@playwright/test'

/** Collects uncaught exceptions thrown in the page. Assert it is empty at the end of each test. */
export function collectPageErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  return errors
}

/** Open a route (hash routing) and wait for its page heading. */
export async function openRoute(page: Page, path: string, heading: string | RegExp): Promise<void> {
  await page.goto('/#' + path)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)
}

/** A <Stat> tile: role="group" labelled by its caption. */
export function stat(scope: Page | Locator, label: string): Locator {
  return scope.getByRole('group', { name: label, exact: true })
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Assert a <Stat> tile shows `value` (and optional `unit`) right after its label.
 * For numeric values without a unit, a look-ahead stops "63" from matching "630" or "63.5"
 * (pass `hint` when the tile's hint text starts with a digit).
 */
export async function expectStat(scope: Page | Locator, label: string, value: string, unit = '', hint = ''): Promise<void> {
  let tail = unit ? `\\s*${escapeRe(unit)}` : ''
  if (hint) tail += `\\s*${escapeRe(hint)}`
  else if (!unit && /\d$/.test(value)) tail = '(?![\\d.,])'
  await expect(stat(scope, label)).toHaveText(new RegExp(`^${escapeRe(label)}\\s*${escapeRe(value)}${tail}`))
}

/** Local calendar date as YYYY-MM-DD, offset by `days` from today. */
export function localDate(days = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Every localStorage key the app persists (without the 'mew:' prefix). */
export const STORAGE_KEYS = [
  'calculators.tab',
  'calculators.takt',
  'calculators.oee',
  'calculators.stack',
  'calculators.balance',
  'calculators.units',
  'spc.datasets',
  'spc.activeId',
  'downtime.events',
  'downtime.oee',
  'downtime.hoursPerDay',
  'downtime.seeded',
  'quality.pfmea',
  'quality.whys',
  'quality.fishbone',
  'quality.8d',
  'quality.tab',
  'changes.ecns',
  'changes.ecnCounters',
  'changes.handovers',
  'changes.actions',
] as const

export const ROUTES = [
  { path: '/', heading: 'Dashboard' },
  { path: '/calculators', heading: 'Calculators' },
  { path: '/spc', heading: 'SPC & Capability' },
  { path: '/downtime', heading: 'Downtime & OEE' },
  { path: '/quality', heading: 'PFMEA & Root Cause' },
  { path: '/changes', heading: 'Changes & Handover' },
] as const
