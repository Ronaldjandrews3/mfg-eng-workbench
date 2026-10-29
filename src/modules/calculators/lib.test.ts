import { describe, expect, it } from 'vitest'
import { balanceLine, convert, convertAll, oee, oeeTone, parseNum, safeCeil, sig, stackUp, taktTime, UNIT_CATEGORIES, type StackDim } from './lib'
import {
  DEFAULT_BALANCE,
  DEFAULT_OEE,
  DEFAULT_STACK,
  DEFAULT_TAKT,
  DEFAULT_UNITS,
  sanitizeBalance,
  sanitizeStack,
  sanitizeTab,
  withDefaults,
} from './state'

function unwrap<T>(r: { ok: true; value: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(`expected ok, got error: ${r.error}`)
  return r.value
}
function errorOf<T>(r: { ok: true; value: T } | { ok: false; error: string }): string {
  if (r.ok) throw new Error('expected an error result')
  return r.error
}

describe('parseNum', () => {
  it('parses numbers and trims whitespace', () => {
    expect(parseNum(' 12.5 ')).toBe(12.5)
    expect(parseNum('-3')).toBe(-3)
    expect(parseNum('1e3')).toBe(1000)
    expect(parseNum(7)).toBe(7)
  })
  it('returns NaN for blank, junk and non-finite input', () => {
    expect(parseNum('')).toBeNaN()
    expect(parseNum('   ')).toBeNaN()
    expect(parseNum('abc')).toBeNaN()
    expect(parseNum('Infinity')).toBeNaN()
    expect(parseNum(Infinity)).toBeNaN()
    expect(parseNum(null)).toBeNaN()
    expect(parseNum(undefined)).toBeNaN()
  })
  it('accepts only decimal / scientific notation (regression: "0x10" was 16)', () => {
    expect(parseNum('0x10')).toBeNaN()
    expect(parseNum('0b101')).toBeNaN()
    expect(parseNum('0o17')).toBeNaN()
    expect(parseNum('-Infinity')).toBeNaN()
    expect(parseNum('1_000')).toBeNaN()
    expect(parseNum('\t\n')).toBeNaN()
    expect(parseNum('.5')).toBe(0.5)
    expect(parseNum('5.')).toBe(5)
    expect(parseNum('+2.5E-2')).toBe(0.025)
    expect(parseNum('1e999')).toBeNaN()
  })
})

describe('sig', () => {
  it('rounds to significant figures', () => {
    expect(sig(123456789, 6)).toBe(123457000)
    expect(sig(0.000123456789, 3)).toBe(0.000123)
    expect(sig(25.4)).toBe(25.4)
    expect(sig(0)).toBe(0)
  })
  it('returns NaN for non-finite input', () => {
    expect(sig(Infinity)).toBeNaN()
    expect(sig(NaN)).toBeNaN()
  })
})

describe('safeCeil', () => {
  it('ignores floating-point fuzz just above an integer', () => {
    expect(safeCeil(3.0000000000000004)).toBe(3)
    expect(safeCeil(3)).toBe(3)
  })
  it('still rounds genuine fractions up', () => {
    expect(safeCeil(3.01)).toBe(4)
    expect(safeCeil(0.2)).toBe(1)
  })
})

describe('taktTime', () => {
  const base = { shiftMinutes: 480, breakMinutes: 30, shiftsPerDay: 2, demandPerDay: 900 }

  it('computes takt and hourly rate (2 × 450 min, 900/day → 60 s, 60/h)', () => {
    const r = unwrap(taktTime(base))
    expect(r.netMinutesPerShift).toBe(450)
    expect(r.availableSecPerDay).toBe(54000)
    expect(r.taktSec).toBeCloseTo(60, 10)
    expect(r.requiredPerHour).toBeCloseTo(60, 10)
    expect(r.line).toBeNull()
  })

  it('computes a non-round takt (480 min, 1 shift, 450/day → 64 s, 56.25/h)', () => {
    const r = unwrap(taktTime({ shiftMinutes: 480, breakMinutes: 0, shiftsPerDay: 1, demandPerDay: 450 }))
    expect(r.taktSec).toBeCloseTo(64, 10)
    expect(r.requiredPerHour).toBeCloseTo(56.25, 10)
  })

  it('sizes the line: 170 s work at 60 s takt → 3 stations; capacity with 3 = 952/day', () => {
    const r = unwrap(taktTime({ ...base, workContentSec: 170, stationsAvailable: 3 }))
    expect(r.line?.requiredStations).toBe(3)
    expect(r.line?.capacityPerDay).toBe(952) // floor(54000 × 3 / 170 = 952.94)
    expect(r.line?.canMeetDemand).toBe(true)
  })

  it('flags a line that cannot meet demand (2 stations → 635/day < 900)', () => {
    const r = unwrap(taktTime({ ...base, workContentSec: 170, stationsAvailable: 2 }))
    expect(r.line?.capacityPerDay).toBe(635)
    expect(r.line?.canMeetDemand).toBe(false)
  })

  it('leaves canMeetDemand unknown when stations are not entered', () => {
    const r = unwrap(taktTime({ ...base, workContentSec: 170, stationsAvailable: NaN }))
    expect(r.line?.requiredStations).toBe(3)
    expect(r.line?.canMeetDemand).toBeNull()
    expect(r.line?.capacityPerDay).toBeNull()
  })

  it('does not over-count stations when work is an exact multiple of a non-terminating takt', () => {
    const r = unwrap(taktTime({ shiftMinutes: 60, breakMinutes: 0, shiftsPerDay: 1, demandPerDay: 7, workContentSec: (3600 / 7) * 3 }))
    expect(r.line?.requiredStations).toBe(3)
  })

  it('rejects zero demand, zero time and impossible breaks', () => {
    expect(errorOf(taktTime({ ...base, demandPerDay: 0 }))).toMatch(/demand/i)
    expect(errorOf(taktTime({ ...base, shiftMinutes: 0 }))).toMatch(/shift length/i)
    expect(errorOf(taktTime({ ...base, breakMinutes: 480 }))).toMatch(/shorter than the shift/i)
    expect(errorOf(taktTime({ ...base, breakMinutes: -5 }))).toMatch(/breaks/i)
    expect(errorOf(taktTime({ ...base, shiftsPerDay: 0 }))).toMatch(/shifts per day/i)
    expect(errorOf(taktTime({ ...base, demandPerDay: NaN }))).toMatch(/demand/i)
  })

  it('rejects non-positive work content and fractional station counts', () => {
    expect(errorOf(taktTime({ ...base, workContentSec: 0 }))).toMatch(/work content/i)
    expect(errorOf(taktTime({ ...base, workContentSec: 100, stationsAvailable: 2.5 }))).toMatch(/whole number/i)
    expect(errorOf(taktTime({ ...base, workContentSec: 100, stationsAvailable: 0 }))).toMatch(/stations/i)
  })
})

describe('oee', () => {
  // Classic worked example: 420 min planned, 47 min down, 1 s ideal CT, 19 271 made, 18 848 good.
  const classic = { plannedMin: 420, downtimeMin: 47, idealCycleSec: 1, totalCount: 19271, goodCount: 18848 }

  it('computes A, P, Q and OEE', () => {
    const r = unwrap(oee(classic))
    expect(r.runTimeMin).toBe(373)
    expect(r.availability).toBeCloseTo(373 / 420, 10) // 0.888095
    expect(r.performance).toBeCloseTo(19271 / 22380, 10) // 0.861081
    expect(r.quality).toBeCloseTo(18848 / 19271, 10) // 0.978050
    expect(r.oee).toBeCloseTo(0.747937, 6)
    expect(r.performanceDataError).toBe(false)
  })

  it('matches the shortcut OEE = good × ideal CT ÷ planned time', () => {
    const r = unwrap(oee(classic))
    expect(r.oee).toBeCloseTo((18848 * 1) / (420 * 60), 10)
  })

  it('clamps performance > 100 % and flags it as a data error', () => {
    const r = unwrap(oee({ plannedMin: 100, downtimeMin: 0, idealCycleSec: 6, totalCount: 1100, goodCount: 1100 }))
    expect(r.performanceRaw).toBeCloseTo(1.1, 10)
    expect(r.performance).toBe(1)
    expect(r.oee).toBeCloseTo(1, 10)
    expect(r.performanceDataError).toBe(true)
  })

  it('handles zero good parts (quality and OEE = 0)', () => {
    const r = unwrap(oee({ ...classic, goodCount: 0 }))
    expect(r.quality).toBe(0)
    expect(r.oee).toBe(0)
  })

  it('rejects impossible inputs', () => {
    expect(errorOf(oee({ ...classic, plannedMin: 0 }))).toMatch(/planned/i)
    expect(errorOf(oee({ ...classic, downtimeMin: 420 }))).toMatch(/downtime/i)
    expect(errorOf(oee({ ...classic, downtimeMin: -1 }))).toMatch(/downtime/i)
    expect(errorOf(oee({ ...classic, idealCycleSec: 0 }))).toMatch(/ideal cycle/i)
    expect(errorOf(oee({ ...classic, totalCount: 0 }))).toMatch(/total count/i)
    expect(errorOf(oee({ ...classic, totalCount: 10.5 }))).toMatch(/total count/i)
    expect(errorOf(oee({ ...classic, goodCount: 20000 }))).toMatch(/cannot exceed/i)
    expect(errorOf(oee({ ...classic, goodCount: -1 }))).toMatch(/good count/i)
  })
})

describe('oeeTone', () => {
  it('rates against world-class benchmarks', () => {
    expect(oeeTone('availability', 0.9)).toBe('good')
    expect(oeeTone('availability', 0.85)).toBe('warn')
    expect(oeeTone('availability', 0.79)).toBe('bad')
    expect(oeeTone('performance', 0.95)).toBe('good')
    expect(oeeTone('quality', 0.999)).toBe('good')
    expect(oeeTone('quality', 0.99)).toBe('warn')
    expect(oeeTone('quality', 0.9)).toBe('bad')
    expect(oeeTone('oee', 0.85)).toBe('good')
    expect(oeeTone('oee', 0.6)).toBe('warn')
    expect(oeeTone('oee', 0.59)).toBe('bad')
  })
  it('treats non-finite values as bad', () => {
    expect(oeeTone('oee', NaN)).toBe('bad')
  })
})

describe('stackUp', () => {
  // Gap = housing (50 ±0.1) − bearing (20 +0.05/−0.15) − shoulder (29.5 +0.2/−0)
  const dims: StackDim[] = [
    { name: 'Housing', nominal: 50, plus: 0.1, minus: 0.1, direction: 1 },
    { name: 'Bearing', nominal: 20, plus: 0.05, minus: 0.15, direction: -1 },
    { name: 'Shoulder', nominal: 29.5, plus: 0.2, minus: 0, direction: -1 },
  ]

  it('computes nominal and worst-case limits with asymmetric tolerances', () => {
    const r = unwrap(stackUp(dims))
    expect(r.nominal).toBeCloseTo(0.5, 10)
    expect(r.wcMax).toBeCloseTo(0.75, 10) // 50.1 − 19.85 − 29.5
    expect(r.wcMin).toBeCloseTo(0.15, 10) // 49.9 − 20.05 − 29.7
  })

  it('mean-shifts asymmetric tolerances before RSS', () => {
    const r = unwrap(stackUp(dims))
    // means: 50, 19.95, 29.6 → 0.45; half-tols all 0.1 → √0.03
    expect(r.mean).toBeCloseTo(0.45, 10)
    expect(r.rss).toBeCloseTo(Math.sqrt(0.03), 10)
    expect(r.rssMin).toBeCloseTo(0.276795, 6)
    expect(r.rssMax).toBeCloseTo(0.623205, 6)
    expect(r.contributions.map((c) => c.varianceShare)).toEqual([expect.closeTo(1 / 3, 10), expect.closeTo(1 / 3, 10), expect.closeTo(1 / 3, 10)])
  })

  it('RSS is tighter than worst case for symmetric tolerances', () => {
    const r = unwrap(
      stackUp([
        { name: 'A', nominal: 10, plus: 0.1, minus: 0.1, direction: 1 },
        { name: 'B', nominal: 5, plus: 0.1, minus: 0.1, direction: 1 },
      ]),
    )
    expect(r.nominal).toBeCloseTo(15, 10)
    expect(r.wcMin).toBeCloseTo(14.8, 10)
    expect(r.wcMax).toBeCloseTo(15.2, 10)
    expect(r.rssMin).toBeCloseTo(15 - Math.SQRT2 * 0.1, 10)
    expect(r.rssMax).toBeCloseTo(15.141421, 6)
  })

  it('judges spec limits for worst case and RSS separately', () => {
    const both = unwrap(stackUp(dims, { lsl: 0.1, usl: 0.8 }))
    expect(both.wcPass).toBe(true)
    expect(both.rssPass).toBe(true)
    const tight = unwrap(stackUp(dims, { lsl: 0.2, usl: 0.8 }))
    expect(tight.wcPass).toBe(false) // 0.15 < 0.2
    expect(tight.rssPass).toBe(true) // 0.2768 ≥ 0.2
    const uslOnly = unwrap(stackUp(dims, { usl: 0.7 }))
    expect(uslOnly.wcPass).toBe(false)
    expect(uslOnly.rssPass).toBe(true)
  })

  it('returns null pass/fail without spec limits', () => {
    const r = unwrap(stackUp(dims, { lsl: NaN, usl: NaN }))
    expect(r.wcPass).toBeNull()
    expect(r.rssPass).toBeNull()
  })

  it('handles zero tolerances without NaN shares', () => {
    const r = unwrap(stackUp([{ name: 'A', nominal: 3, plus: 0, minus: 0, direction: 1 }]))
    expect(r.rss).toBe(0)
    expect(r.rssMin).toBe(3)
    expect(r.contributions[0].varianceShare).toBe(0)
  })

  it('rejects empty lists and invalid rows', () => {
    expect(errorOf(stackUp([]))).toMatch(/at least one/i)
    expect(errorOf(stackUp([{ ...dims[0], nominal: NaN }]))).toMatch(/nominal for Housing/)
    expect(errorOf(stackUp([{ ...dims[0], plus: -0.1 }]))).toMatch(/plus tolerance/i)
    expect(errorOf(stackUp([{ ...dims[0], minus: -0.1 }]))).toMatch(/minus tolerance/i)
    expect(errorOf(stackUp([{ ...dims[0], name: '', minus: NaN }]))).toMatch(/row 1/)
    expect(errorOf(stackUp(dims, { lsl: 1, usl: 0.5 }))).toMatch(/LSL/)
  })
})

describe('balanceLine', () => {
  it('reports efficiency vs. bottleneck and vs. takt separately', () => {
    // Default tasks, takt 60: stations 55 | 60 | 15 | 50 → Σ 180; bottleneck = takt = 60, so both agree
    const r = unwrap(balanceLine([30, 25, 20, 40, 15, 50].map((time, i) => ({ name: `t${i}`, time })), 60))
    expect(r.stations).toHaveLength(4)
    expect(r.maxStationTime).toBe(60)
    expect(r.efficiency).toBeCloseTo(180 / 240, 12)
    expect(r.efficiencyVsTakt).toBeCloseTo(180 / 240, 12)
    // Takt 120 separates them
    const t = unwrap(balanceLine([30, 25, 20, 40, 15, 50].map((time, i) => ({ name: `t${i}`, time })), 120))
    // 30+25+20+40 = 115 | 15+50 = 65 → bottleneck 115
    expect(t.efficiency).toBeCloseTo(180 / 230, 12)
    expect(t.efficiencyVsTakt).toBeCloseTo(180 / 240, 12)
  })

  const tasks = [30, 25, 20, 40, 15, 50].map((time, i) => ({ name: `T${i + 1}`, time }))

  it('fills stations sequentially without exceeding takt', () => {
    const r = unwrap(balanceLine(tasks, 60))
    expect(r.stations.map((s) => s.load)).toEqual([55, 60, 15, 50])
    expect(r.stations[1].tasks.map((t) => t.name)).toEqual(['T3', 'T4'])
    expect(r.stations.map((s) => s.idle)).toEqual([5, 0, 45, 10])
    expect(r.totalWork).toBe(180)
    expect(r.maxStationTime).toBe(60)
    expect(r.efficiency).toBeCloseTo(0.75, 10) // 180 / (4 × 60)
    expect(r.balanceDelay).toBeCloseTo(0.25, 10)
    expect(r.theoreticalMinStations).toBe(3)
    expect(r.overTaktTasks).toEqual([])
  })

  it('gives a task longer than takt its own flagged station', () => {
    const r = unwrap(balanceLine([{ name: 'a', time: 30 }, { name: 'b', time: 70 }, { name: 'c', time: 20 }], 60))
    expect(r.stations.map((s) => s.load)).toEqual([30, 70, 20])
    expect(r.stations.map((s) => s.overloaded)).toEqual([false, true, false])
    expect(r.stations[1].idle).toBe(-10)
    expect(r.overTaktTasks).toEqual([1])
    expect(r.efficiency).toBeCloseTo(120 / 210, 10) // 0.5714
    expect(r.theoreticalMinStations).toBe(2)
  })

  it('tolerates float fuzz when a station is exactly at takt (0.1 + 0.2 vs 0.3)', () => {
    const r = unwrap(balanceLine([{ name: 'a', time: 0.1 }, { name: 'b', time: 0.2 }], 0.3))
    expect(r.stations).toHaveLength(1)
    expect(r.efficiency).toBeCloseTo(1, 10)
  })

  it('a single task gives 100 % efficiency', () => {
    const r = unwrap(balanceLine([{ name: 'only', time: 42 }], 60))
    expect(r.stations).toHaveLength(1)
    expect(r.efficiency).toBe(1)
    expect(r.balanceDelay).toBe(0)
  })

  it('rejects empty task lists, zero takt and non-positive task times', () => {
    expect(errorOf(balanceLine([], 60))).toMatch(/at least one task/i)
    expect(errorOf(balanceLine(tasks, 0))).toMatch(/takt/i)
    expect(errorOf(balanceLine(tasks, NaN))).toMatch(/takt/i)
    expect(errorOf(balanceLine([{ name: 'x', time: 0 }], 60))).toMatch(/Time for x/)
    expect(errorOf(balanceLine([{ name: '', time: NaN }], 60))).toMatch(/task 1/)
  })
})

describe('convert', () => {
  const c = (cat: string, v: number, from: string, to: string) => unwrap(convert(cat, v, from, to))

  it('length', () => {
    expect(c('length', 1, 'in', 'mm')).toBeCloseTo(25.4, 12)
    expect(c('length', 1, 'mm', 'in')).toBeCloseTo(0.0393700787, 10)
    expect(c('length', 1000, 'thou', 'in')).toBeCloseTo(1, 12)
    expect(c('length', 1, 'thou', 'um')).toBeCloseTo(25.4, 10)
    expect(c('length', 1, 'mm', 'um')).toBeCloseTo(1000, 10)
    expect(c('length', -2, 'in', 'mm')).toBeCloseTo(-50.8, 10)
  })

  it('torque', () => {
    expect(c('torque', 100, 'Nm', 'lbf_ft')).toBeCloseTo(73.756215, 5)
    expect(c('torque', 1, 'lbf_ft', 'lbf_in')).toBeCloseTo(12, 10)
    expect(c('torque', 1, 'Nm', 'lbf_in')).toBeCloseTo(8.850746, 5)
    expect(c('torque', 1, 'kgf_cm', 'Nm')).toBeCloseTo(0.0980665, 10)
  })

  it('pressure', () => {
    expect(c('pressure', 1, 'bar', 'psi')).toBeCloseTo(14.503774, 5)
    expect(c('pressure', 1, 'MPa', 'bar')).toBeCloseTo(10, 10)
    expect(c('pressure', 100, 'psi', 'kPa')).toBeCloseTo(689.475729, 5)
  })

  it('force', () => {
    expect(c('force', 1, 'lbf', 'N')).toBeCloseTo(4.4482216, 6)
    expect(c('force', 1, 'kgf', 'lbf')).toBeCloseTo(2.2046226, 6)
  })

  it('surface roughness Ra', () => {
    expect(c('roughness', 0.8, 'um', 'uin')).toBeCloseTo(31.496063, 5)
    expect(c('roughness', 32, 'uin', 'um')).toBeCloseTo(0.8128, 10)
    expect(errorOf(convert('roughness', -1, 'um', 'uin'))).toMatch(/negative/i)
  })

  it('temperature fixed points', () => {
    expect(c('temperature', 100, 'C', 'F')).toBeCloseTo(212, 10)
    expect(c('temperature', 100, 'C', 'K')).toBeCloseTo(373.15, 10)
    expect(c('temperature', -40, 'C', 'F')).toBeCloseTo(-40, 10)
    expect(c('temperature', 32, 'F', 'C')).toBeCloseTo(0, 10)
    expect(c('temperature', 0, 'K', 'C')).toBeCloseTo(-273.15, 10)
    expect(c('temperature', -459.67, 'F', 'K')).toBeCloseTo(0, 10)
  })

  it('temperature round-trips', () => {
    for (const v of [-50, 0, 37.5, 1234.56]) {
      expect(c('temperature', c('temperature', v, 'C', 'F'), 'F', 'C')).toBeCloseTo(v, 9)
      expect(c('temperature', c('temperature', v, 'C', 'K'), 'K', 'C')).toBeCloseTo(v, 9)
      expect(c('temperature', c('temperature', c('temperature', v, 'C', 'F'), 'F', 'K'), 'K', 'C')).toBeCloseTo(v, 9)
    }
  })

  it('rejects temperatures below absolute zero', () => {
    expect(errorOf(convert('temperature', -300, 'C', 'F'))).toMatch(/absolute zero/i)
    expect(errorOf(convert('temperature', -1, 'K', 'C'))).toMatch(/absolute zero/i)
    expect(errorOf(convert('temperature', -500, 'F', 'K'))).toMatch(/absolute zero/i)
  })

  it('rejects non-numeric input and unknown units', () => {
    expect(errorOf(convert('length', NaN, 'mm', 'in'))).toMatch(/enter a number/i)
    expect(errorOf(convert('volume', 1, 'l', 'gal'))).toMatch(/unknown quantity/i)
    expect(errorOf(convert('length', 1, 'mm', 'furlong'))).toMatch(/unknown unit/i)
    expect(errorOf(convert('temperature', 1, 'C', 'R'))).toMatch(/unknown temperature/i)
  })
})

describe('convertAll', () => {
  it('converts to every unit of the category in order', () => {
    const r = unwrap(convertAll('length', 1, 'in'))
    expect(r.map((x) => x.unit)).toEqual(['mm', 'in', 'um', 'thou'])
    expect(r.map((x) => x.value)).toEqual([expect.closeTo(25.4, 10), expect.closeTo(1, 12), expect.closeTo(25400, 6), expect.closeTo(1000, 8)])
  })
  it('covers every declared category', () => {
    for (const cat of UNIT_CATEGORIES) expect(convertAll(cat.id, 1, cat.units[0].id).ok).toBe(true)
  })
  it('propagates errors', () => {
    expect(errorOf(convertAll('temperature', -1, 'K'))).toMatch(/absolute zero/i)
    expect(errorOf(convertAll('nope', 1, 'x'))).toMatch(/unknown quantity/i)
  })
})

describe('regression: corrupt persisted calculator state', () => {
  it('stackUp and balanceLine tolerate rows without a name', () => {
    const noName = { nominal: 1, plus: 0, minus: 0, direction: 1 } as unknown as StackDim
    expect(unwrap(stackUp([noName])).contributions[0].name).toBe('')
    expect(errorOf(stackUp([{ ...noName, nominal: NaN }]))).toMatch(/row 1/)
    const task = { time: 10 } as unknown as { name: string; time: number }
    expect(unwrap(balanceLine([task], 60)).stations[0].tasks[0].name).toBe('')
    expect(errorOf(balanceLine([{ time: 0 } as unknown as { name: string; time: number }], 60))).toMatch(/task 1/)
  })

  it('sanitizeStack drops non-objects, defaults missing fields and dedupes ids', () => {
    expect(sanitizeStack(null)).toEqual(DEFAULT_STACK)
    expect(sanitizeStack([1, 2])).toEqual(DEFAULT_STACK)
    expect(sanitizeStack({ rows: { a: 1 } }).rows).toEqual(DEFAULT_STACK.rows)
    const s = sanitizeStack({ rows: [null, 3, 'x', [], { id: 'a', nominal: 5 }, { id: 'a', name: { x: 1 }, direction: -1 }, {}], lsl: 1, usl: {} })
    expect(s.rows).toEqual([
      { id: 'a', name: '', nominal: '5', plus: '0', minus: '0', direction: '1' },
      { id: 'a-2', name: '', nominal: '', plus: '0', minus: '0', direction: '-1' },
      { id: 'row-3', name: '', nominal: '', plus: '0', minus: '0', direction: '1' },
    ])
    expect(s.lsl).toBe('1')
    expect(s.usl).toBe(DEFAULT_STACK.usl)
  })

  it('sanitizeBalance drops non-objects and defaults missing fields', () => {
    expect(sanitizeBalance('junk')).toEqual(DEFAULT_BALANCE)
    expect(sanitizeBalance({ takt: '60', tasks: [null] })).toEqual({ takt: '60', tasks: [] })
    expect(sanitizeBalance({ takt: null, tasks: [{ id: 'a', time: '10' }] })).toEqual({ takt: DEFAULT_BALANCE.takt, tasks: [{ id: 'a', name: '', time: '10' }] })
    expect(sanitizeBalance({ tasks: 'x' }).tasks).toEqual(DEFAULT_BALANCE.tasks)
  })

  it('withDefaults falls back to defaults for wrong-typed fields (takt, oee, units)', () => {
    expect(withDefaults({ shiftMinutes: { x: 1 }, breakMinutes: 15, demandPerDay: null, extra: 'drop' }, DEFAULT_TAKT)).toEqual({ ...DEFAULT_TAKT, breakMinutes: '15' })
    expect(withDefaults({ plannedMin: [], goodCount: true, totalCount: NaN }, DEFAULT_OEE)).toEqual(DEFAULT_OEE)
    expect(withDefaults({ category: { id: 'length' }, value: '2', from: false }, DEFAULT_UNITS)).toEqual({ ...DEFAULT_UNITS, value: '2' })
    expect(withDefaults([null], DEFAULT_TAKT)).toBe(DEFAULT_TAKT)
  })

  it('sanitizeTab accepts only known tab ids', () => {
    expect(sanitizeTab('balance')).toBe('balance')
    expect(sanitizeTab({})).toBe('takt')
    expect(sanitizeTab('nope')).toBe('takt')
  })
})
