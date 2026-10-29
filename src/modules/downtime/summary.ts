import type { DashboardTile } from '../../lib/dashboard'
import { fmt, fmtPct } from '../../lib/format'
import { readStored } from '../../lib/storage'
import {
  computeOee,
  filterEvents,
  lastNDays,
  NO_FILTERS,
  overlapMinutes,
  paretoBy,
  sanitizeEvents,
  sanitizeOee,
  sortOee,
  type DowntimeEvent,
  type OeeRecord,
} from './analysis'

export const EVENTS_KEY = 'downtime.events'
export const OEE_KEY = 'downtime.oee'

/** Pure: dashboard tiles for the last 7 days (today inclusive) relative to `now`. */
export function buildSummary(events: DowntimeEvent[], oee: OeeRecord[], now: Date): DashboardTile[] {
  const range = lastNDays(now, 7)
  const inRange = filterEvents(events, NO_FILTERS, range)
  const total = inRange.reduce((s, e) => s + overlapMinutes(e, range), 0)
  const unplanned = inRange.filter((e) => !e.planned)
  const unplannedMin = unplanned.reduce((s, e) => s + overlapMinutes(e, range), 0)
  const top = paretoBy(inRange, range, 'category')[0]

  const tiles: DashboardTile[] = [
    {
      label: 'Downtime, last 7 days',
      value: `${fmt(total, 0)} min`,
      tone: total === 0 ? 'good' : 'warn',
      hint: `${inRange.length} event${inRange.length === 1 ? '' : 's'}`,
    },
    {
      label: 'Top loss reason',
      value: top ? top.key : '—',
      tone: top ? 'bad' : 'neutral',
      hint: top ? `${fmt(top.minutes, 0)} min · ${fmtPct(top.pct, 0)}` : 'No downtime logged',
    },
    {
      label: 'MTTR, last 7 days',
      value: unplanned.length > 0 ? `${fmt(unplannedMin / unplanned.length, 0)} min` : '—',
      tone: 'info',
      hint: `${unplanned.length} unplanned stop${unplanned.length === 1 ? '' : 's'}`,
    },
  ]

  const sorted = sortOee(oee)
  const latest = sorted[sorted.length - 1]
  if (latest) {
    const r = computeOee(latest).oee
    if (r !== null) {
      tiles.push({
        label: 'Latest shift OEE',
        value: fmtPct(r),
        tone: r >= 0.85 ? 'good' : r >= 0.6 ? 'warn' : 'bad',
        hint: `${latest.line} · ${latest.date} ${latest.shift}`,
      })
    }
  }
  return tiles
}

/** Dashboard tiles. Never throws: corrupt or missing storage yields zeroed tiles. */
export function summary(): DashboardTile[] {
  try {
    return buildSummary(sanitizeEvents(readStored<unknown>(EVENTS_KEY, [])), sanitizeOee(readStored<unknown>(OEE_KEY, [])), new Date())
  } catch {
    return []
  }
}
