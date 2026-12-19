import { lastNDays, NO_FILTERS, type DowntimeEvent } from './analysis'
import { modelRecovery } from './recovery'
import { seedEvents } from './seed'

const range = { start: new Date('2026-01-10T00:00:00Z'), end: new Date('2026-01-10T02:00:00Z') }
const at = (minute: number) => new Date(range.start.getTime() + minute * 60_000).toISOString()

function stop(start: number, end: number, fields: Partial<DowntimeEvent> = {}): DowntimeEvent {
  return { id: 'duplicate', category: 'Mechanical', machine: 'Press', line: 'A', reason: '', reportedBy: '',
    planned: false, start: at(start), end: at(end), ...fields }
}

describe('line downtime recovery', () => {
  it('ranks the seeded losses by unplanned minutes and leaves the original records intact', () => {
    const now = new Date(2026, 0, 20)
    const events = seedEvents(now, () => 'demo')
    const original = structuredClone(events)
    const model = modelRecovery(events, lastNDays(now, 14), NO_FILTERS, 'category', '', 50)!
    expect(model.selected.key).toBe('Mechanical')
    expect(model.changes).toHaveLength(4)
    expect(model).toMatchObject({ before: 710, after: 582.5, recovered: 127.5, overlap: 0 })
    expect(model.rows).toEqual([
      { line: 'Line 1', before: 430, after: 302.5, recovered: 127.5 },
      { line: 'Line 2', before: 280, after: 280, recovered: 0 },
    ])
    expect(events).toEqual(original)
  })

  it('retains concurrent stops hidden by machine and category filters and respects the line scope', () => {
    const events = [
      stop(0, 60),
      stop(45, 75, { machine: 'Drill', category: 'Quality' }),
      stop(0, 120, { line: 'B' }),
    ]
    const filters = { line: 'A', machine: 'Press', category: 'Mechanical' }
    const model = modelRecovery(events, range, filters, 'machine', 'Press', 50)!
    // 0..60 shortened to 0..30. Only 30..45 opens up, as 45..75 is already lost.
    expect(model).toMatchObject({ before: 75, after: 60, shortened: 30, overlap: 15, recovered: 15 })
    expect(model.changes).toHaveLength(1)
  })

  it('keeps planned work fixed even with the same machine and category', () => {
    const events = [stop(0, 60), stop(0, 90, { planned: true })]
    const model = modelRecovery(events, range, NO_FILTERS, 'machine', 'Press', 100)!
    expect(model).toMatchObject({ before: 90, after: 90, shortened: 60, recovered: 0, overlap: 60 })
    expect(model.options[0].minutes).toBe(60)
  })

  it('merges concurrent target stops on each line separately', () => {
    const events = [stop(0, 60), stop(0, 60, { machine: 'Lathe' }), stop(0, 60, { line: 'B' })]
    const model = modelRecovery(events, range, NO_FILTERS, 'category', 'Mechanical', 50)!
    expect(model).toMatchObject({ before: 120, after: 60, shortened: 90, recovered: 60, overlap: 30 })
  })

  it('shortens full events before clipping both boundaries and drops disjoint records', () => {
    const events = [stop(-60, 60), stop(90, 170), stop(-10, 0), stop(120, 130)]
    const model = modelRecovery(events, range, NO_FILTERS, 'category', '', 50)!
    expect(model.changes.map(({ before, after }) => [before, after])).toEqual([[30, 30], [60, 0]])
    expect(model).toMatchObject({ before: 90, after: 30, recovered: 60 })
  })

  it('falls back to the largest eligible loss when a target disappears', () => {
    const model = modelRecovery([stop(0, 40), stop(60, 80, { machine: 'Drill' })], range, NO_FILTERS, 'machine', 'Lathe', 25)!
    expect(model.selected.key).toBe('Press')
    expect(model.recovered).toBe(10)
  })

  it('returns no scenario for empty or planned-only windows', () => {
    expect(modelRecovery([], range, NO_FILTERS, 'machine', '', 50)).toBeNull()
    expect(modelRecovery([stop(0, 60, { planned: true })], range, NO_FILTERS, 'machine', '', 50)).toBeNull()
  })

  it.each([[0, 0], [-20, 0], [100, 60], [120, 60], [NaN, 0]])('bounds the reduction at %s percent', (pct, recovered) => {
    expect(modelRecovery([stop(0, 60)], range, NO_FILTERS, 'category', '', pct)?.recovered).toBe(recovered)
  })
})
