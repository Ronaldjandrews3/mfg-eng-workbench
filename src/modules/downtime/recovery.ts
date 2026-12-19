import {
  filterEvents, NO_FILTERS, overlapMinutes, paretoBy, sortByStart, unionMinutes,
  type DateRange, type DowntimeEvent, type EventFilters, type ParetoDimension,
} from './analysis'

/**
 * Replay the log with shorter unplanned stops. A line is stopped whenever any
 * of its machines is stopped. A hidden event or a planned stop can therefore
 * absorb some or all of the reduction in repair time.
 */
export function modelRecovery(
  events: DowntimeEvent[],
  range: DateRange,
  filters: EventFilters,
  dimension: ParetoDimension,
  target: string,
  reductionPct: number,
) {
  const scope = filterEvents(events, { ...NO_FILTERS, line: filters.line }, range)
  const eligible = filterEvents(scope, filters, range).filter((event) => !event.planned)
  const options = paretoBy(eligible, range, dimension)
  const selected = options.find((item) => item.key === target) ?? options[0]
  if (!selected) return null

  const cut = Number.isFinite(reductionPct) ? Math.min(100, Math.max(0, reductionPct)) / 100 : 0
  const matches = eligible.filter((event) => event[dimension] === selected.key)
  const revised = new Map<DowntimeEvent, DowntimeEvent>()
  const changes = sortByStart(matches, 'desc').map((event) => {
    // Shorten the actual repair first, then clip both intervals to the window.
    // A stop spanning the end of the window might still fill it after a cut.
    const start = Date.parse(event.start)
    const end = start + Math.round((Date.parse(event.end) - start) * (1 - cut))
    const next = { ...event, end: new Date(end).toISOString() }
    revised.set(event, next)
    return { event, before: overlapMinutes(event, range), after: overlapMinutes(next, range) }
  })

  const lines = new Map<string, DowntimeEvent[]>()
  for (const event of scope) {
    const row = lines.get(event.line) ?? []
    row.push(event)
    lines.set(event.line, row)
  }
  const rows = Array.from(lines, ([line, stops]) => {
    const before = unionMinutes(stops, range)
    const after = unionMinutes(stops.map((event) => revised.get(event) ?? event), range)
    return { line, before, after, recovered: before - after }
  }).sort((a, b) => b.before - a.before || a.line.localeCompare(b.line))

  const before = rows.reduce((sum, row) => sum + row.before, 0)
  const after = rows.reduce((sum, row) => sum + row.after, 0)
  const recovered = before - after
  const shortened = changes.reduce((sum, change) => sum + change.before - change.after, 0)
  const overlap = Math.max(0, shortened - recovered)
  return { options, selected, changes, rows, before, after, recovered, shortened, overlap }
}
