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
import { seedEvents, seedOee } from './seed'

export const EVENTS_KEY = 'downtime.events'
export const OEE_KEY = 'downtime.oee'
/** Set once the Downtime page has seeded (or been offered) its demo data. */
export const SEEDED_KEY = 'downtime.seeded'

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
      // An empty log is "no data", not "no downtime": never show it as good.
      tone: events.length === 0 ? 'neutral' : total === 0 ? 'good' : 'warn',
      hint: events.length === 0 ? 'No events logged yet' : `${inRange.length} event${inRange.length === 1 ? '' : 's'}`,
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
    const o = computeOee(latest)
    const r = o.oee
    if (r !== null) {
      // A record with performance > 100 % is a data error: never show it as 'good'.
      const tone = r >= 0.85 ? 'good' : r >= 0.6 ? 'warn' : 'bad'
      tiles.push({
        label: 'Latest shift OEE',
        value: fmtPct(r),
        tone: o.performanceDataError && tone === 'good' ? 'warn' : tone,
        hint: `${latest.line} · ${latest.date} ${latest.shift}${o.performanceDataError ? ' · data error: performance > 100%' : ''}`,
      })
    }
  }
  return tiles
}

/**
 * What the Downtime page would show for the current storage. The page seeds demo data on its first visit
 * (when SEEDED_KEY is unset and a key is missing or unreadable), so the dashboard uses the same seed rather
 * than reporting an empty log until the user happens to open /downtime.
 */
export function storedOrSeed(now: Date): { events: DowntimeEvent[]; oee: OeeRecord[] } {
  const seeded = Boolean(readStored<unknown>(SEEDED_KEY, false))
  let n = 0
  const id = () => `seed-${n++}`
  return {
    events: sanitizeEvents(readStored<unknown>(EVENTS_KEY, seeded ? [] : seedEvents(now, id))),
    oee: sanitizeOee(readStored<unknown>(OEE_KEY, seeded ? [] : seedOee(now, id))),
  }
}

/** Dashboard tiles. Never throws: corrupt storage yields zeroed tiles. */
export function summary(): DashboardTile[] {
  try {
    const now = new Date()
    const { events, oee } = storedOrSeed(now)
    return buildSummary(events, oee, now)
  } catch {
    return []
  }
}
