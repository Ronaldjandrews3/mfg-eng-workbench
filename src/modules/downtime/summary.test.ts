import { uid, writeStored } from '../../lib/storage'
import { seedEvents, seedOee } from './seed'
import { buildSummary, EVENTS_KEY, OEE_KEY, SEEDED_KEY, summary } from './summary'

describe('downtime summary', () => {
  it('regression: before /downtime is ever visited, shows what the page will seed (not a green empty log)', () => {
    const byLabel = Object.fromEntries(summary().map((t) => [t.label, t]))
    expect(byLabel['Downtime, last 7 days'].value).toBe('330 min')
    expect(byLabel['Downtime, last 7 days'].tone).toBe('warn')
    expect(byLabel['Latest shift OEE'].value).toBe('89.7%')
  })

  it('an empty log after seeding (demo cleared) is neutral, never good', () => {
    writeStored(SEEDED_KEY, true)
    const tiles = summary()
    expect(tiles.map((t) => [t.label, t.value])).toEqual([
      ['Downtime, last 7 days', '0 min'],
      ['Top loss reason', '—'],
      ['MTTR, last 7 days', '—'],
    ])
    expect(tiles[0].tone).toBe('neutral')
    expect(tiles[0].hint).toBe('No events logged yet')
    writeStored(EVENTS_KEY, [])
    expect(summary()[0].tone).toBe('neutral')
  })

  it('zero downtime in the last 7 days with older events logged is good', () => {
    const now = new Date(2026, 0, 20, 12)
    const old = seedEvents(new Date(2025, 11, 1, 12), uid)
    const tile = buildSummary(old, [], now)[0]
    expect(tile.value).toBe('0 min')
    expect(tile.tone).toBe('good')
  })

  it('never throws on corrupt storage', () => {
    writeStored(SEEDED_KEY, true)
    localStorage.setItem('mew:' + EVENTS_KEY, '{not json')
    localStorage.setItem('mew:' + OEE_KEY, '[1, null, {"date": 5}]')
    expect(() => summary()).not.toThrow()
    expect(summary()[0].value).toBe('0 min')
    writeStored(EVENTS_KEY, [{ start: 'x' }, 42, null])
    expect(summary()[0].value).toBe('0 min')
  })

  it('summarises seeded storage (last 7 days incl. today)', () => {
    const now = new Date()
    writeStored(EVENTS_KEY, seedEvents(now, uid))
    writeStored(OEE_KEY, seedOee(now, uid))
    const byLabel = Object.fromEntries(summary().map((t) => [t.label, t]))
    // Seed rows 1–6 days ago: 40 + 90 + 20 + 60 (planned) + 30 + 50 + 15 + 25 = 330 min, 8 events
    expect(byLabel['Downtime, last 7 days'].value).toBe('330 min')
    expect(byLabel['Downtime, last 7 days'].hint).toBe('8 events')
    // Mechanical: 90 + 50 = 140 of 330
    expect(byLabel['Top loss reason'].value).toBe('Mechanical')
    // 270 unplanned min over 7 stops = 38.6
    expect(byLabel['MTTR, last 7 days'].value).toBe('39 min')
    // Latest seeded shift: 861 good × 30 s / 480 min = 89.7%
    expect(byLabel['Latest shift OEE'].value).toBe('89.7%')
    expect(byLabel['Latest shift OEE'].tone).toBe('good')
  })

  it('regression: a shift with performance > 100% is never shown as a good OEE', () => {
    const now = new Date(2026, 9, 29, 12)
    const rec = { id: 'x', date: '2026-10-29', line: 'L1', shift: '1st', plannedMin: 480, runMin: 480, idealCycleSec: 60, totalCount: 600, goodCount: 600 }
    const tile = buildSummary([], [rec], now).find((t) => t.label === 'Latest shift OEE')!
    expect(tile.value).toBe('100.0%')
    expect(tile.tone).toBe('warn')
    expect(tile.hint).toMatch(/data error/i)
  })

  it('buildSummary is deterministic for a fixed now', () => {
    const now = new Date(2026, 0, 20, 12)
    const tiles = buildSummary(seedEvents(now, uid), [], now)
    expect(tiles).toHaveLength(3)
    expect(tiles[0].value).toBe('330 min')
  })
})
