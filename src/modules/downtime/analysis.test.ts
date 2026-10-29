import {
  computeOee,
  dailyTrend,
  deriveEnd,
  deriveRunTime,
  durationMinutes,
  EMPTY_DRAFT,
  eventsToCsvRows,
  filterEvents,
  lastNDays,
  NO_FILTERS,
  overlapMinutes,
  pareto,
  paretoBy,
  parseDay,
  rangeDays,
  rangeFromDays,
  reliability,
  reliabilityMetrics,
  sanitizeEvents,
  sanitizeOee,
  sortByStart,
  toLocalInput,
  unionMinutes,
  validateDraft,
  type Category,
  type DowntimeEvent,
  type EventDraft,
} from './analysis'
import { seedEvents, seedOee } from './seed'

// All dates are built with the local-time Date constructor so the tests pass in any time zone.
// Month index is 0-based: L(2026, 0, 10, 8) = Jan 10 2026 08:00 local.
const L = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo, d, h, mi)
let n = 0
function ev(start: Date, minutes: number, over: Partial<DowntimeEvent> = {}): DowntimeEvent {
  return {
    id: `e${++n}`,
    machine: 'M1',
    line: 'L1',
    category: 'Mechanical',
    reason: '',
    start: start.toISOString(),
    end: new Date(start.getTime() + minutes * 60_000).toISOString(),
    planned: false,
    reportedBy: '',
    ...over,
  }
}

describe('pareto', () => {
  it('sorts descending, computes cumulative %, and cuts the vital few at exactly 80%', () => {
    // total 100: A50 (50%), B30 (80%), C10 (90%), D6 (96%), E4 (100%)
    const p = pareto([
      { key: 'C', minutes: 10 },
      { key: 'A', minutes: 20 },
      { key: 'E', minutes: 4 },
      { key: 'B', minutes: 30 },
      { key: 'A', minutes: 30 }, // aggregates with the first A → 50
      { key: 'D', minutes: 6 },
    ])
    expect(p.map((i) => i.key)).toEqual(['A', 'B', 'C', 'D', 'E'])
    expect(p.map((i) => i.minutes)).toEqual([50, 30, 10, 6, 4])
    expect(p.map((i) => i.pct)).toEqual([0.5, 0.3, 0.1, 0.06, 0.04])
    expect(p.map((i) => i.cumPct)).toEqual([0.5, 0.8, 0.9, 0.96, 1])
    // B lands exactly on 80% so it is included; C starts at 80% so it is not.
    expect(p.filter((i) => i.vital).map((i) => i.key)).toEqual(['A', 'B'])
  })

  it('includes the item that crosses 80%', () => {
    // total 300: 120 (40%), 60 (60%), 50 (76.7%), 40 (90%), 30 (100%)
    const p = pareto([
      { key: 'Mech', minutes: 120 },
      { key: 'Elec', minutes: 60 },
      { key: 'Chg', minutes: 50 },
      { key: 'Qual', minutes: 40 },
      { key: 'Oth', minutes: 30 },
    ])
    expect(p[2].cumPct).toBeCloseTo(230 / 300, 10)
    expect(p.filter((i) => i.vital).map((i) => i.key)).toEqual(['Mech', 'Elec', 'Chg', 'Qual'])
  })

  it('breaks ties alphabetically and a single item is the vital few', () => {
    // Zeta 40 and Alpha 40 tie → Alpha first. cum: 40%, 80%, 100% → Mid starts at 80% so is not vital.
    const p = pareto([
      { key: 'Zeta', minutes: 40 },
      { key: 'Mid', minutes: 20 },
      { key: 'Alpha', minutes: 40 },
    ])
    expect(p.map((i) => i.key)).toEqual(['Alpha', 'Zeta', 'Mid'])
    expect(p.map((i) => i.cumPct)).toEqual([0.4, 0.8, 1])
    expect(p.map((i) => i.vital)).toEqual([true, true, false])
  })

  it('handles empty input and drops zero / invalid minutes', () => {
    expect(pareto([])).toEqual([])
    expect(pareto([{ key: 'x', minutes: 0 }, { key: 'y', minutes: NaN }, { key: 'z', minutes: -5 }])).toEqual([])
    expect(pareto([{ key: 'only', minutes: 7 }])).toEqual([{ key: 'only', minutes: 7, pct: 1, cumPct: 1, vital: true }])
  })

  it('paretoBy groups by category or machine with range clipping', () => {
    const r = rangeFromDays('2026-01-10', '2026-01-10')!
    const events = [
      ev(L(2026, 0, 9, 23, 30), 60, { category: 'Electrical', machine: 'P1' }), // 30 min inside
      ev(L(2026, 0, 10, 8), 20, { category: 'Mechanical', machine: 'P2' }),
      ev(L(2026, 0, 10, 9), 15, { category: 'Mechanical', machine: 'P1' }),
    ]
    expect(paretoBy(events, r, 'category').map((i) => [i.key, i.minutes])).toEqual([
      ['Mechanical', 35],
      ['Electrical', 30],
    ])
    expect(paretoBy(events, r, 'machine').map((i) => [i.key, i.minutes])).toEqual([
      ['P1', 45],
      ['P2', 20],
    ])
  })
})

describe('pareto tie case explained', () => {
  it('Mid 40 / Alpha 30 / Zeta 30: cum before Zeta is 70% (< 80%) so Zeta IS vital', () => {
    const p = pareto([
      { key: 'Zeta', minutes: 30 },
      { key: 'Alpha', minutes: 30 },
      { key: 'Mid', minutes: 40 },
    ])
    // Mid 40% · Alpha 70% · Zeta 100% — Zeta is needed to reach 80%.
    expect(p.map((i) => i.cumPct)).toEqual([0.4, 0.7, 1])
    expect(p.every((i) => i.vital)).toBe(true)
  })
})

describe('reliability (MTBF / MTTR / availability)', () => {
  it('core formulas with hand-calculated values', () => {
    // 2 failures, 120 min unplanned, 1920 min scheduled (2 days × 16 h)
    // MTTR = 60, MTBF = (1920 − 120) / 2 = 900, A = 900 / 960 = 0.9375
    expect(reliabilityMetrics(2, 120, 1920)).toEqual({ mttr: 60, mtbf: 900, availability: 0.9375 })
  })

  it('returns nulls (shown as —) when there are no failures', () => {
    expect(reliabilityMetrics(0, 0, 1920)).toEqual({ mttr: null, mtbf: null, availability: null })
  })

  it('regression: MTBF / availability are null (not 0) without a usable scheduled time', () => {
    for (const scheduled of [0, -60, NaN, Infinity]) {
      expect(reliabilityMetrics(2, 120, scheduled)).toEqual({ mttr: 60, mtbf: null, availability: null })
    }
    const r = rangeFromDays('2026-01-10', '2026-01-11')!
    const events = [ev(L(2026, 0, 10, 8), 30), ev(L(2026, 0, 11, 8), 90)]
    for (const hours of [0, NaN, null as unknown as number, '' as unknown as number]) {
      expect(reliability(events, r, hours)[0]).toMatchObject({ failures: 2, mttr: 60, mtbf: null, availability: null })
    }
  })

  it('per machine: planned events add downtime but are not failures', () => {
    const r = rangeFromDays('2026-01-10', '2026-01-11')!
    expect(rangeDays(r)).toBe(2)
    const rows = reliability(
      [
        ev(L(2026, 0, 10, 8), 30, { machine: 'M1' }),
        ev(L(2026, 0, 11, 14), 90, { machine: 'M1' }),
        ev(L(2026, 0, 11, 6), 60, { machine: 'M1', planned: true, category: 'Planned maintenance' }),
        ev(L(2026, 0, 10, 12), 45, { machine: 'M2', planned: true, category: 'Planned maintenance' }),
      ],
      r,
      16,
    )
    expect(rows).toHaveLength(2)
    const m1 = rows.find((x) => x.machine === 'M1')!
    expect(m1).toMatchObject({ failures: 2, unplannedMin: 120, plannedMin: 60, totalMin: 180, mttr: 60, mtbf: 900, availability: 0.9375 })
    const m2 = rows.find((x) => x.machine === 'M2')!
    expect(m2).toMatchObject({ failures: 0, unplannedMin: 0, plannedMin: 45, totalMin: 45, mttr: null, mtbf: null, availability: null })
    // sorted by total downtime desc
    expect(rows[0].machine).toBe('M1')
  })

  it('clips a failure spanning the range start and still counts it once', () => {
    const r = rangeFromDays('2026-01-10', '2026-01-10')! // 1 day × 10 h = 600 min
    const rows = reliability([ev(L(2026, 0, 9, 23), 120)], r, 10) // 60 min inside
    expect(rows[0]).toMatchObject({ failures: 1, unplannedMin: 60, mttr: 60, mtbf: 540, availability: 0.9 })
  })
})

describe('date range filtering', () => {
  const r = rangeFromDays('2026-01-10', '2026-01-11')!

  it('builds a half-open range covering both calendar days', () => {
    expect(r.start).toEqual(L(2026, 0, 10))
    expect(r.end).toEqual(L(2026, 0, 12))
    expect(rangeFromDays('2026-01-11', '2026-01-10')).toBeNull()
    expect(rangeFromDays('2026-02-30', '2026-03-01')).toBeNull()
    expect(parseDay('2026-01-10')).toEqual(L(2026, 0, 10))
  })

  it('applies the inclusive-start / exclusive-end overlap rule', () => {
    const atStart = ev(L(2026, 0, 10, 0, 0), 10) // starts exactly at range start → in
    const endsAtStart = ev(L(2026, 0, 9, 23, 0), 60) // ends exactly at range start → out
    const spansStart = ev(L(2026, 0, 9, 23, 30), 60) // 30 min inside → in
    const lastMinute = ev(L(2026, 0, 11, 23, 59), 1) // last minute of the 'to' day → in
    const atEnd = ev(L(2026, 0, 12, 0, 0), 10) // starts exactly at exclusive end → out
    const spansEnd = ev(L(2026, 0, 11, 23, 0), 120) // 60 min inside → in
    const all = [atStart, endsAtStart, spansStart, lastMinute, atEnd, spansEnd]
    expect(filterEvents(all, NO_FILTERS, r).map((e) => e.id)).toEqual([atStart.id, spansStart.id, lastMinute.id, spansEnd.id])
    expect(overlapMinutes(spansStart, r)).toBe(30)
    expect(overlapMinutes(spansEnd, r)).toBe(60)
    expect(overlapMinutes(endsAtStart, r)).toBe(0)
  })

  it('combines line / machine / category filters', () => {
    const a = ev(L(2026, 0, 10, 8), 10, { line: 'L1', machine: 'P1', category: 'Electrical' })
    const b = ev(L(2026, 0, 10, 9), 10, { line: 'L2', machine: 'P2', category: 'Electrical' })
    const c = ev(L(2026, 0, 10, 10), 10, { line: 'L1', machine: 'P3', category: 'Quality' })
    expect(filterEvents([a, b, c], { line: 'L1', machine: '', category: '' }, r)).toEqual([a, c])
    expect(filterEvents([a, b, c], { line: '', machine: '', category: 'Electrical' }, r)).toEqual([a, b])
    expect(filterEvents([a, b, c], { line: 'L1', machine: 'P3', category: 'Quality' }, null)).toEqual([c])
  })

  it('lastNDays includes today and the previous n-1 days', () => {
    const lr = lastNDays(L(2026, 0, 10, 15, 30), 7)
    expect(lr.start).toEqual(L(2026, 0, 4))
    expect(lr.end).toEqual(L(2026, 0, 11))
    expect(rangeDays(lr)).toBe(7)
  })

  it('sorts by start in either direction', () => {
    const a = ev(L(2026, 0, 10, 9), 5)
    const b = ev(L(2026, 0, 10, 8), 5)
    expect(sortByStart([a, b], 'asc')).toEqual([b, a])
    expect(sortByStart([b, a], 'desc')).toEqual([a, b])
  })
})

describe('duration derivation', () => {
  it('derives minutes from start/end and end from start + minutes', () => {
    const s = L(2026, 0, 10, 8, 15).toISOString()
    const e = L(2026, 0, 10, 9, 45).toISOString()
    expect(durationMinutes(s, e)).toBe(90)
    expect(deriveEnd(s, 90)).toBe(e)
    expect(durationMinutes(e, s)).toBe(-90)
    expect(durationMinutes('nope', e)).toBeNaN()
  })

  it('crosses midnight', () => {
    expect(durationMinutes(L(2026, 0, 10, 23, 30).toISOString(), L(2026, 0, 11, 0, 45).toISOString())).toBe(75)
  })
})

describe('validateDraft', () => {
  const base: EventDraft = { ...EMPTY_DRAFT, machine: 'Press 1', line: 'Line 1', start: '2026-01-10T08:00', end: '2026-01-10T08:45' }

  it('accepts a valid start/end draft and normalises to ISO', () => {
    const r = validateDraft(base)
    expect(r.errors).toEqual({})
    expect(r.value?.start).toBe(L(2026, 0, 10, 8).toISOString())
    expect(r.value?.end).toBe(L(2026, 0, 10, 8, 45).toISOString())
  })

  it('rejects end before (or equal to) start', () => {
    expect(validateDraft({ ...base, end: '2026-01-10T07:59' }).errors.end).toBe('End must be after start')
    expect(validateDraft({ ...base, end: '2026-01-10T08:00' }).errors.end).toBe('End must be after start')
    expect(validateDraft({ ...base, end: '2026-01-10T07:59' }).value).toBeUndefined()
  })

  it('duration mode: requires duration > 0 and derives the end', () => {
    const d = { ...base, endMode: 'duration' as const }
    expect(validateDraft({ ...d, duration: '0' }).errors.duration).toMatch(/greater than 0/)
    expect(validateDraft({ ...d, duration: '-5' }).errors.duration).toMatch(/greater than 0/)
    expect(validateDraft({ ...d, duration: '' }).errors.duration).toMatch(/greater than 0/)
    expect(validateDraft({ ...d, duration: '25' }).value?.end).toBe(L(2026, 0, 10, 8, 25).toISOString())
  })

  it('requires machine, line, valid category and start', () => {
    const r = validateDraft({ ...EMPTY_DRAFT, category: 'Gremlins', end: '2026-01-10T08:00' })
    expect(Object.keys(r.errors).sort()).toEqual(['category', 'line', 'machine', 'start'])
  })

  it('round-trips through toLocalInput', () => {
    expect(toLocalInput(L(2026, 0, 10, 8, 5).toISOString())).toBe('2026-01-10T08:05')
    expect(toLocalInput('bad')).toBe('')
  })
})

describe('dailyTrend', () => {
  it('buckets by local day across a month boundary and splits events at midnight', () => {
    const r = rangeFromDays('2026-01-30', '2026-02-02')!
    const b = dailyTrend(
      [
        ev(L(2026, 0, 31, 23), 120), // 60 min Jan 31 + 60 min Feb 1 (unplanned)
        ev(L(2026, 0, 30, 10), 30, { planned: true }),
        ev(L(2026, 1, 2, 7), 15),
        ev(L(2026, 1, 3, 7), 15), // outside range
      ],
      r,
    )
    expect(b).toEqual([
      { date: '2026-01-30', planned: 30, unplanned: 0, total: 30 },
      { date: '2026-01-31', planned: 0, unplanned: 60, total: 60 },
      { date: '2026-02-01', planned: 0, unplanned: 60, total: 60 },
      { date: '2026-02-02', planned: 0, unplanned: 15, total: 15 },
    ])
  })

  it('emits zero buckets for days without events', () => {
    const b = dailyTrend([], rangeFromDays('2026-02-27', '2026-03-01')!)
    expect(b.map((x) => x.date)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01'])
    expect(b.every((x) => x.total === 0)).toBe(true)
  })
})

describe('computeOee', () => {
  it('hand-calculated A × P × Q', () => {
    // A = 420/480 = 0.875; P = (30 s × 760 / 60) / 420 = 380/420; Q = 722/760 = 0.95
    // OEE = good × ideal / planned = 722 × 0.5 / 480 = 361/480
    const r = computeOee({ plannedMin: 480, runMin: 420, idealCycleSec: 30, totalCount: 760, goodCount: 722 })
    expect(r.availability).toBe(0.875)
    expect(r.performance).toBeCloseTo(380 / 420, 12)
    expect(r.quality).toBe(0.95)
    expect(r.oee).toBeCloseTo(361 / 480, 12)
    expect(r.errors).toEqual([])
  })

  it('good > total is an error: no quality or OEE', () => {
    const r = computeOee({ plannedMin: 480, runMin: 420, idealCycleSec: 30, totalCount: 100, goodCount: 101 })
    expect(r.errors).toContain('Good count cannot exceed total count')
    expect(r.quality).toBeNull()
    expect(r.oee).toBeNull()
    expect(r.availability).toBe(0.875)
  })

  it('zero planned time is an error with nothing computed', () => {
    const r = computeOee({ plannedMin: 0, runMin: 0, idealCycleSec: 30, totalCount: 0, goodCount: 0 })
    expect(r.errors).toContain('Planned time must be greater than 0')
    expect([r.availability, r.performance, r.quality, r.oee]).toEqual([null, null, null, null])
  })

  it('zero run time → A = 0 and OEE = 0; run > planned is an error', () => {
    const z = computeOee({ plannedMin: 480, runMin: 0, idealCycleSec: 30, totalCount: 0, goodCount: 0 })
    expect(z.availability).toBe(0)
    expect(z.performance).toBeNull()
    expect(z.oee).toBe(0)
    expect(computeOee({ plannedMin: 480, runMin: 500, idealCycleSec: 30, totalCount: 1, goodCount: 1 }).errors).toHaveLength(1)
  })

  it('warns when performance exceeds 100% and clamps it (Calculators convention)', () => {
    const r = computeOee({ plannedMin: 480, runMin: 400, idealCycleSec: 60, totalCount: 500, goodCount: 500 })
    expect(r.performanceRaw).toBe(1.25)
    expect(r.performance).toBe(1)
    expect(r.performanceDataError).toBe(true)
    expect(r.warnings).toHaveLength(1)
    expect(r.warnings[0]).toMatch(/Data error: performance is 125\.0%/)
    expect(r.errors).toEqual([])
  })

  it('regression: OEE never exceeds 100% (planned 480, run 480, CT 60 s, 600/600)', () => {
    const r = computeOee({ plannedMin: 480, runMin: 480, idealCycleSec: 60, totalCount: 600, goodCount: 600 })
    expect(r.performanceRaw).toBe(1.25)
    expect(r.oee).toBe(1)
    expect(r.performanceDataError).toBe(true)
    const ok = computeOee({ plannedMin: 480, runMin: 480, idealCycleSec: 48, totalCount: 600, goodCount: 600 })
    expect(ok.performanceDataError).toBe(false)
    expect(ok.oee).toBe(1)
  })

  it('rejects good > total', () => {
    const r = computeOee({ plannedMin: 480, runMin: 480, idealCycleSec: 60, totalCount: 600, goodCount: 601 })
    expect(r.errors).toContain('Good count cannot exceed total count')
    expect(r.oee).toBeNull()
  })
})

describe('deriveRunTime', () => {
  it('subtracts unplanned downtime on that line inside the shift window', () => {
    const events = [
      ev(L(2026, 0, 10, 5, 30), 60, { line: 'L1' }), // 30 min inside 1st shift (06:00–14:00)
      ev(L(2026, 0, 10, 9), 20, { line: 'L1' }),
      ev(L(2026, 0, 10, 10), 45, { line: 'L1', planned: true }), // planned: ignored
      ev(L(2026, 0, 10, 10), 45, { line: 'L2' }), // other line: ignored
      ev(L(2026, 0, 10, 14), 30, { line: 'L1' }), // 2nd shift: ignored
    ]
    expect(deriveRunTime(events, 'L1', '2026-01-10', '1st', 480)).toEqual({ runMin: 430, downtimeMin: 50 })
    expect(deriveRunTime(events, 'L1', '2026-01-10', '2nd', 480)).toEqual({ runMin: 450, downtimeMin: 30 })
  })

  it('regression: overlapping stops on the same line are merged, not double-counted', () => {
    const conc = [ev(L(2026, 0, 10, 6), 120, { machine: 'M1' }), ev(L(2026, 0, 10, 6), 120, { machine: 'M2' })]
    expect(deriveRunTime(conc, 'L1', '2026-01-10', '1st', 480)).toEqual({ runMin: 360, downtimeMin: 120 })
    // Partial overlap 07:00–09:00 + 08:00–10:00 → 07:00–10:00; a stop from 05:00 is clipped to the 06:00 shift start.
    const partial = [ev(L(2026, 0, 10, 7), 120, { machine: 'M1' }), ev(L(2026, 0, 10, 8), 120, { machine: 'M2' }), ev(L(2026, 0, 10, 5), 90, { machine: 'M3' })]
    expect(deriveRunTime(partial, 'L1', '2026-01-10', '1st', 480)).toEqual({ runMin: 270, downtimeMin: 210 })
    const win = { start: L(2026, 0, 10, 6), end: L(2026, 0, 10, 14) }
    expect(unionMinutes([], win)).toBe(0)
    // Nested and touching intervals
    expect(unionMinutes([ev(L(2026, 0, 10, 8), 60), ev(L(2026, 0, 10, 8, 15), 15), ev(L(2026, 0, 10, 9), 30)], win)).toBe(90)
  })

  it('3rd shift crosses midnight; returns null for bad input', () => {
    const events = [ev(L(2026, 0, 11, 1), 40, { line: 'L1' })]
    expect(deriveRunTime(events, 'L1', '2026-01-10', '3rd', 480)).toEqual({ runMin: 440, downtimeMin: 40 })
    expect(deriveRunTime(events, 'L1', '2026-01-10', '3rd', 0)).toBeNull()
    expect(deriveRunTime(events, 'L1', 'x', '1st', 480)).toBeNull()
  })
})

describe('sanitizing, seeding and export', () => {
  it('drops corrupt events and records, never throws', () => {
    expect(sanitizeEvents(null)).toEqual([])
    expect(sanitizeEvents('garbage')).toEqual([])
    const good = ev(L(2026, 0, 10, 8), 10)
    const out = sanitizeEvents([good, null, 5, { start: 'x', end: 'y' }, { ...good, id: 'rev', end: good.start }, { ...good, id: 'cat', category: 'Bogus' }])
    expect(out.map((e) => e.id)).toEqual([good.id, 'cat'])
    expect(out[1].category).toBe<Category>('Other')
    expect(sanitizeOee({})).toEqual([])
    expect(sanitizeOee([{ id: 'a', date: '2026-01-10', line: 'L1', shift: '1st', plannedMin: 480, runMin: 400, idealCycleSec: 30, totalCount: 10, goodCount: 11 }])).toEqual([])
  })

  it('seeds ~15 valid events within the last 14 days, none in the future', () => {
    const now = L(2026, 9, 29, 10)
    let i = 0
    const s = seedEvents(now, () => `s${i++}`)
    expect(s.length).toBe(15)
    expect(sanitizeEvents(s)).toHaveLength(15)
    const r = lastNDays(now, 14)
    expect(filterEvents(s, NO_FILTERS, r)).toHaveLength(15)
    expect(s.every((e) => Date.parse(e.end) <= now.getTime())).toBe(true)
    expect(sanitizeOee(seedOee(now, () => `o${i++}`))).toHaveLength(6)
  })

  it('exports CSV rows with duration and type', () => {
    const rows = eventsToCsvRows([ev(L(2026, 0, 10, 8), 45, { planned: true, reason: 'PM' })])
    expect(rows[0]).toMatchObject({ start: '2026-01-10 08:00', end: '2026-01-10 08:45', duration_min: 45, type: 'Planned', reason: 'PM' })
  })
})
