import { describe, expect, it } from 'vitest'
import { STORAGE_PREFIX, writeStored } from '../../lib/storage'
import { DEFAULT_OEE, DEFAULT_TAKT, KEYS, oeeInputFromState, taktInputFromState, withDefaults } from './state'
import { summary } from './summary'

describe('state helpers', () => {
  it('withDefaults falls back for non-objects and merges partial objects', () => {
    expect(withDefaults(null, DEFAULT_TAKT)).toBe(DEFAULT_TAKT)
    expect(withDefaults([1, 2], DEFAULT_TAKT)).toBe(DEFAULT_TAKT)
    expect(withDefaults('x', DEFAULT_TAKT)).toBe(DEFAULT_TAKT)
    expect(withDefaults({ demandPerDay: '10' }, DEFAULT_TAKT)).toEqual({ ...DEFAULT_TAKT, demandPerDay: '10' })
  })
  it('maps string state to numeric inputs (blank → NaN)', () => {
    expect(taktInputFromState({ ...DEFAULT_TAKT, workContentSec: '' })).toMatchObject({ shiftMinutes: 480, breakMinutes: 30, workContentSec: NaN })
    expect(oeeInputFromState(DEFAULT_OEE)).toEqual({ plannedMin: 420, downtimeMin: 47, idealCycleSec: 1, totalCount: 19271, goodCount: 18848 })
  })
})

describe('summary', () => {
  it('returns no tiles when nothing has been saved', () => {
    expect(summary()).toEqual([])
  })

  it('reports takt and OEE from saved inputs', () => {
    writeStored(KEYS.takt, DEFAULT_TAKT)
    writeStored(KEYS.oee, DEFAULT_OEE)
    const tiles = summary()
    expect(tiles).toHaveLength(2)
    expect(tiles[0]).toMatchObject({ label: 'Takt time', value: '60 s', hint: '3 station(s) needed', tone: 'info' })
    expect(tiles[1]).toMatchObject({ label: 'Last OEE calc', value: '74.8%', tone: 'warn' })
  })

  it('marks takt bad when the line cannot meet demand', () => {
    writeStored(KEYS.takt, { ...DEFAULT_TAKT, stationsAvailable: '2' })
    expect(summary()[0].tone).toBe('bad')
  })

  it('skips invalid inputs and never throws on corrupt storage', () => {
    writeStored(KEYS.takt, { ...DEFAULT_TAKT, demandPerDay: '0' })
    localStorage.setItem(STORAGE_PREFIX + KEYS.oee, '{not json')
    expect(() => summary()).not.toThrow()
    expect(summary()).toEqual([])
    writeStored(KEYS.takt, 42)
    writeStored(KEYS.oee, ['junk'])
    expect(summary()).toEqual([]) // non-object shapes are ignored, not replaced by defaults
  })
})
