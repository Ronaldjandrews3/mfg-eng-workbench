import {
  analyze,
  beyondLimits,
  capability,
  constantsFor,
  controlChart,
  cpkTone,
  displayDigits,
  erfc,
  expectedPpm,
  fmtIndex,
  histogram,
  minMax,
  imrChart,
  normalCdf,
  parseValues,
  range,
  runRules,
  sampleStdDev,
  SPC_CONSTANTS,
  subgroupRows,
  toSubgroups,
  validateSpec,
  xbarRChart,
  type RuleId,
} from './stats'
import { fmtTick, labelRows, niceTicks } from './chartUtils'

const NO_SPEC = { lsl: null, usl: null, target: null }
const rule = (values: number[], id: RuleId, cl = 0, sigma = 1) => runRules(values, cl, sigma).find((r) => r.rule === id)!.indices

describe('SPC constants table', () => {
  it('matches the standard table at n = 5', () => {
    const k = constantsFor(5)!
    expect(k.A2).toBe(0.577)
    expect(k.D4).toBe(2.114)
    expect(k.d2).toBe(2.326)
    expect(k.D3).toBe(0)
    expect(k.A3).toBe(1.427)
    expect(k.B4).toBe(2.089)
    expect(k.c4).toBeCloseTo(0.94, 4)
  })

  it('spot-checks other sizes and covers n = 2..10 only', () => {
    expect(SPC_CONSTANTS[2]).toMatchObject({ A2: 1.88, d2: 1.128, D4: 3.267 })
    expect(SPC_CONSTANTS[7]).toMatchObject({ D3: 0.076, D4: 1.924, d2: 2.704 })
    expect(SPC_CONSTANTS[10]).toMatchObject({ A2: 0.308, d2: 3.078, B3: 0.284 })
    expect(Object.keys(SPC_CONSTANTS).map(Number)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(constantsFor(1)).toBeNull()
    expect(constantsFor(11)).toBeNull()
  })

  it('has D3 = 0 for n ≤ 6 and d2 strictly increasing', () => {
    for (let n = 2; n <= 6; n++) expect(SPC_CONSTANTS[n].D3).toBe(0)
    for (let n = 3; n <= 10; n++) expect(SPC_CONSTANTS[n].d2).toBeGreaterThan(SPC_CONSTANTS[n - 1].d2)
  })
})

describe('X̄-R chart', () => {
  /*
   * Hand calculation, n = 3 (A2 = 1.023, D3 = 0, D4 = 2.574, d2 = 1.693):
   *   subgroup   values     mean  range
   *   1          1, 2, 3     2      2
   *   2          2, 3, 4     3      2
   *   3          1, 3, 5     3      4
   *   4          2, 2, 2     2      0
   *   X̄̄ = (2+3+3+2)/4 = 2.5         R̄ = (2+2+4+0)/4 = 2
   *   UCLx = 2.5 + 1.023·2 = 4.546   LCLx = 2.5 − 2.046 = 0.454
   *   UCLr = 2.574·2 = 5.148         LCLr = 0·2 = 0
   *   σ within = R̄/d2 = 2/1.693 = 1.181335…
   */
  const subgroups = [
    [1, 2, 3],
    [2, 3, 4],
    [1, 3, 5],
    [2, 2, 2],
  ]

  it('computes centre lines and limits by hand', () => {
    const c = xbarRChart(subgroups, 3)!
    expect(c.kind).toBe('xbar-r')
    expect(c.location.values).toEqual([2, 3, 3, 2])
    expect(c.dispersion.values).toEqual([2, 2, 4, 0])
    expect(c.location.cl).toBeCloseTo(2.5, 10)
    expect(c.location.ucl).toBeCloseTo(4.546, 10)
    expect(c.location.lcl).toBeCloseTo(0.454, 10)
    expect(c.dispersion.cl).toBeCloseTo(2, 10)
    expect(c.dispersion.ucl).toBeCloseTo(5.148, 10)
    expect(c.dispersion.lcl).toBe(0)
    expect(c.sigmaWithin).toBeCloseTo(1.181335, 5)
    // σ of X̄ for the zone rules = A2·R̄/3
    expect(c.location.sigma).toBeCloseTo((1.023 * 2) / 3, 10)
    expect(beyondLimits(c.location)).toEqual([])
  })

  it('builds the same chart from flat values and drops an incomplete final subgroup', () => {
    const c = controlChart([1, 2, 3, 2, 3, 4, 1, 3, 5, 2, 2, 2, 9, 9], 3)!
    expect(c.location.cl).toBeCloseTo(2.5, 10)
    expect(c.subgroups).toHaveLength(4)
  })

  it('uses positive D3 for n = 7 (range LCL above zero)', () => {
    const sg = [
      [1, 2, 3, 4, 5, 6, 7],
      [2, 3, 4, 5, 6, 7, 8],
    ]
    const c = xbarRChart(sg, 7)!
    expect(c.dispersion.cl).toBe(6)
    expect(c.dispersion.lcl).toBeCloseTo(0.076 * 6, 10)
    expect(c.dispersion.ucl).toBeCloseTo(1.924 * 6, 10)
  })

  it('returns null with too few subgroups or a wrong n', () => {
    expect(xbarRChart([[1, 2, 3]], 3)).toBeNull()
    expect(xbarRChart(subgroups, 1)).toBeNull()
    expect(xbarRChart([[1, 2], [3]], 2)).toBeNull()
  })

  it('flags an R point above its UCL', () => {
    const sg = [[0, 1], [0, 1], [0, 1], [0, 1], [0, 1], [0, 1], [0, 1], [0, 1], [0, 1], [0, 10]]
    const c = xbarRChart(sg, 2)!
    // R̄ = (9·1 + 10)/10 = 1.9, UCL = 3.267·1.9 = 6.2073 → subgroup 10 (range 10) is beyond.
    expect(c.dispersion.ucl).toBeCloseTo(6.2073, 6)
    expect(beyondLimits(c.dispersion)).toEqual([9])
  })
})

describe('I-MR chart', () => {
  /*
   * values 10, 12, 11, 13, 12
   * MR = –, 2, 1, 2, 1           MR̄ = 6/4 = 1.5
   * X̄ = 58/5 = 11.6               σ within = 1.5/1.128 = 1.329787…
   * UCL = 11.6 + 3·1.329787 = 15.589362   LCL = 11.6 − 3.989362 = 7.610638
   * UCL(MR) = 3.267·1.5 = 4.9005          LCL(MR) = 0
   */
  it('computes limits by hand', () => {
    const c = imrChart([10, 12, 11, 13, 12])!
    expect(c.kind).toBe('i-mr')
    expect(c.dispersion.values).toEqual([null, 2, 1, 2, 1])
    expect(c.location.cl).toBeCloseTo(11.6, 10)
    expect(c.sigmaWithin).toBeCloseTo(1.329787, 6)
    expect(c.location.ucl).toBeCloseTo(15.589362, 5)
    expect(c.location.lcl).toBeCloseTo(7.610638, 5)
    expect(c.dispersion.cl).toBeCloseTo(1.5, 10)
    expect(c.dispersion.ucl).toBeCloseTo(4.9005, 10)
    expect(c.dispersion.lcl).toBe(0)
    expect(controlChart([10, 12, 11, 13, 12], 1)!.kind).toBe('i-mr')
  })

  it('needs at least two values', () => {
    expect(imrChart([5])).toBeNull()
    expect(imrChart([])).toBeNull()
  })
})

describe('run rules', () => {
  it('Rule 1 fires beyond 3σ on either side, not at exactly 3σ', () => {
    expect(rule([0, 0, 3.5, 0, -3.01], 1)).toEqual([2, 4])
    expect(rule([3, -3, 2.9, 0], 1)).toEqual([])
  })

  it('Rule 2 fires on the 9th consecutive point on one side', () => {
    expect(rule(Array(9).fill(0.5), 2)).toEqual([8])
    expect(rule(Array(10).fill(-0.5), 2)).toEqual([8, 9])
    expect(rule([...Array(3).fill(-1), ...Array(9).fill(1)], 2)).toEqual([11])
  })

  it('Rule 2 does not fire for 8 in a row, a side change, or a point on the CL', () => {
    expect(rule(Array(8).fill(0.5), 2)).toEqual([])
    expect(rule([...Array(8).fill(0.5), -0.5, ...Array(8).fill(0.5)], 2)).toEqual([])
    expect(rule([...Array(4).fill(0.5), 0, ...Array(4).fill(0.5)], 2)).toEqual([])
  })

  it('Rule 3 fires on six points steadily increasing or decreasing', () => {
    expect(rule([1, 2, 3, 4, 5, 6], 3, 0, 100)).toEqual([5])
    expect(rule([6, 5, 4, 3, 2, 1, 0], 3, 0, 100)).toEqual([5, 6])
  })

  it('Rule 3 does not fire on five points, a tie, or a reversal', () => {
    expect(rule([1, 2, 3, 4, 5], 3, 0, 100)).toEqual([])
    expect(rule([1, 2, 3, 3, 4, 5, 6], 3, 0, 100)).toEqual([])
    expect(rule([1, 2, 3, 2, 3, 4, 5], 3, 0, 100)).toEqual([])
  })

  it('Rule 5 fires when 2 of 3 are beyond 2σ on the same side', () => {
    expect(rule([2.5, 0, 2.5], 5)).toEqual([2])
    expect(rule([0, 2.1, 2.2], 5)).toEqual([2])
    expect(rule([-2.5, -2.5, 0], 5)).toEqual([1])
  })

  it('Rule 5 does not fire for opposite sides, a gap of 3, or exactly 2σ', () => {
    expect(rule([2.5, -2.5, 0], 5)).toEqual([])
    expect(rule([2.5, 0, 0, 2.5], 5)).toEqual([])
    expect(rule([2, 2, 2], 5)).toEqual([])
    expect(rule([2.5], 5)).toEqual([])
  })

  it('skips zone rules when σ is zero but still evaluates run rules', () => {
    const r = runRules(Array(9).fill(5), 4, 0)
    expect(r.find((x) => x.rule === 1)!.indices).toEqual([])
    expect(r.find((x) => x.rule === 5)!.indices).toEqual([])
    expect(r.find((x) => x.rule === 2)!.indices).toEqual([8])
  })

  it('a stable in-control series triggers nothing', () => {
    const r = runRules([0.3, -0.4, 0.8, -0.2, 0.1, -0.9, 0.5, -0.1, 0.2, -0.6], 0, 1)
    expect(r.every((x) => x.indices.length === 0)).toBe(true)
  })
})

describe('normal CDF', () => {
  it('matches reference values to better than 1e-6', () => {
    expect(Math.abs(normalCdf(0) - 0.5)).toBeLessThan(1e-7)
    expect(Math.abs(normalCdf(1.96) - 0.9750021048517795)).toBeLessThan(1e-6)
    expect(Math.abs(normalCdf(-3) - 0.0013498980316301)).toBeLessThan(1e-6)
    expect(Math.abs(normalCdf(1) - 0.8413447460685429)).toBeLessThan(1e-6)
    expect(Math.abs(normalCdf(-1.5) - 0.0668072012688581)).toBeLessThan(1e-6)
  })

  it('keeps relative accuracy in the far tail (for PPM)', () => {
    const ref = 9.865876450376946e-10 // Φ(−6)
    expect(Math.abs(normalCdf(-6) - ref) / ref).toBeLessThan(1e-6)
    expect(normalCdf(Infinity)).toBe(1)
    expect(normalCdf(-Infinity)).toBe(0)
  })

  it('is symmetric and erfc(0) = 1', () => {
    expect(erfc(0)).toBeCloseTo(1, 7)
    for (const z of [0.3, 1.1, 2.7]) expect(normalCdf(z) + normalCdf(-z)).toBeCloseTo(1, 12)
  })
})

describe('capability', () => {
  /*
   * values 10, 12, 11, 13, 12; LSL 5, USL 17.  mean 11.6
   * σ within  = MR̄/1.128 = 1.329787        σ overall = sqrt(5.2/4) = sqrt(1.3) = 1.140175
   * Cp  = 12 / (6·1.329787) = 1.503999     Pp  = 12 / (6·1.140175) = 1.754116
   * CPU = 5.4 / (3·1.329787) = 1.353599    PPU = 5.4 / (3·1.140175) = 1.578705
   * CPL = 6.6 / (3·1.329787) = 1.654399    PPL = 6.6 / (3·1.140175) = 1.929528
   * Cpk = min = 1.353599                   Ppk = 1.578705
   */
  const values = [10, 12, 11, 13, 12]
  const sw = 1.5 / 1.128

  it('computes Cp, Cpk, Pp, Ppk on a known dataset', () => {
    const c = capability(values, sw, { lsl: 5, usl: 17, target: null })
    expect(c.mean).toBeCloseTo(11.6, 10)
    expect(c.sigmaOverall).toBeCloseTo(1.140175, 6)
    expect(c.cp).toBeCloseTo(1.503999, 5)
    expect(c.cpk).toBeCloseTo(1.353599, 5)
    expect(c.cpu).toBeCloseTo(1.353599, 5)
    expect(c.cpl).toBeCloseTo(1.654399, 5)
    expect(c.pp).toBeCloseTo(1.754116, 5)
    expect(c.ppk).toBeCloseTo(1.578705, 5)
    expect(c.ppl).toBeCloseTo(1.929528, 5)
    expect(c.ppmObserved).toBe(0)
  })

  it('one-sided USL: Cp/Pp are null, Cpk/Ppk from the upper side', () => {
    const c = capability(values, sw, { lsl: null, usl: 17, target: null })
    expect(c.cp).toBeNull()
    expect(c.pp).toBeNull()
    expect(c.cpl).toBeNull()
    expect(c.cpk).toBeCloseTo(1.353599, 5)
    expect(c.ppk).toBeCloseTo(1.578705, 5)
  })

  it('one-sided LSL: Cpk/Ppk from the lower side', () => {
    const c = capability(values, sw, { lsl: 5, usl: null, target: null })
    expect(c.cp).toBeNull()
    expect(c.cpk).toBeCloseTo(1.654399, 5)
    expect(c.ppk).toBeCloseTo(1.929528, 5)
    // single tail: P(X < 5) under N(11.6, 1.140175)
    expect(c.ppmOverall!).toBeCloseTo(normalCdf((5 - 11.6) / Math.sqrt(1.3)) * 1e6, 6)
  })

  it('estimates PPM from both tails', () => {
    // ±3σ both sides → 2 × 1349.898 PPM
    expect(expectedPpm(0, 1, { lsl: -3, usl: 3, target: null })!).toBeCloseTo(2699.796, 2)
    expect(expectedPpm(0, 1, { lsl: null, usl: 3, target: null })!).toBeCloseTo(1349.898, 2)
    expect(expectedPpm(0, 0, { lsl: -3, usl: 3, target: null })).toBeNull()
    expect(expectedPpm(0, 1, NO_SPEC)).toBeNull()
  })

  it('counts observed PPM', () => {
    const c = capability([1, 2, 3, 4, 10], 1, { lsl: 1.5, usl: 9, target: null })
    expect(c.ppmObserved).toBe(400000)
  })

  it('never returns NaN or Infinity when there is no variation', () => {
    const c = capability([5, 5, 5], 0, { lsl: 4, usl: 6, target: null })
    for (const v of Object.values(c)) expect(v === null || Number.isFinite(v)).toBe(true)
    expect(c.cpk).toBeNull()
    expect(c.pp).toBeNull()
  })

  it('formats indices with two fixed decimals and never shows NaN', () => {
    expect(fmtIndex(1.3)).toBe('1.30')
    expect(fmtIndex(null)).toBe('—')
    expect(fmtIndex(NaN)).toBe('—')
    expect(fmtIndex(Infinity)).toBe('—')
  })

  it('maps Cpk to a tone', () => {
    expect(cpkTone(1.33)).toBe('good')
    expect(cpkTone(1.329)).toBe('warn')
    expect(cpkTone(1)).toBe('warn')
    expect(cpkTone(0.99)).toBe('bad')
    expect(cpkTone(null)).toBe('neutral')
  })

  it('sample standard deviation uses n − 1', () => {
    expect(sampleStdDev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(Math.sqrt(32 / 7), 10)
    expect(sampleStdDev([1])).toBeNull()
  })
})

describe('parsing and validation', () => {
  it('handles blank input', () => {
    expect(parseValues('')).toEqual({ values: [], invalid: [], warnings: [] })
    expect(parseValues('  \n\t , ;  ')).toEqual({ values: [], invalid: [], warnings: [] })
  })

  it('accepts newline, comma, tab, semicolon and space separators', () => {
    expect(parseValues('1, 2\t3\n\n 4;5  6\r\n7').values).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('reports junk tokens instead of guessing', () => {
    const r = parseValues('abc 1 2x NaN Infinity 0x10 -1.5e-3 .5 +4. 25,01')
    expect(r.values).toEqual([1, -0.0015, 0.5, 4, 25, 1])
    expect(r.invalid).toEqual(['abc', '2x', 'NaN', 'Infinity', '0x10'])
  })

  it('regression: warns (never silently guesses) on thousands separators', () => {
    const a = parseValues('1,234.5\n2.5')
    expect(a.values).toEqual([1, 234.5, 2.5]) // still split — commas are separators
    expect(a.warnings).toHaveLength(1)
    expect(a.warnings[0]).toMatch(/"1,234\.5" looks like a number with thousands separators/)
    expect(a.warnings[0]).toMatch(/1 and 234\.5/)
    const b = parseValues('25,012 25,020 -1,000,000')
    expect(b.values).toEqual([25, 12, 25, 20, -1, 0, 0])
    expect(b.warnings[0]).toMatch(/"25,012", "25,020", "-1,000,000" look like numbers with thousands separators/)
  })

  it('regression: warns on a column of decimal-comma values', () => {
    const r = parseValues('10,25\n10,31\n10,28')
    expect(r.values).toEqual([10, 25, 10, 31, 10, 28])
    expect(r.warnings).toHaveLength(1)
    expect(r.warnings[0]).toMatch(/decimal commas.*"10,25" → 10 and 25.*10\.25/)
  })

  it('keeps commas as plain separators without warnings', () => {
    expect(parseValues('1.2,1.3,1.4')).toEqual({ values: [1.2, 1.3, 1.4], invalid: [], warnings: [] })
    expect(parseValues('1, 2, 3\n4,5,6').warnings).toEqual([])
    expect(parseValues('1,2').warnings).toEqual([]) // a single pair is a plain two-value list
    expect(parseValues('25,01 1.5').warnings).toEqual([]) // has a decimal point → commas are separators
  })

  it('regression: min/max/range/histogram/analyze survive very large pastes (no spread into Math.min/max)', () => {
    const big = Array.from({ length: 300_000 }, (_, i) => i % 7)
    expect(minMax(big)).toEqual({ min: 0, max: 6 })
    expect(minMax([])).toBeNull()
    expect(minMax([3, -2, 9, 1])).toEqual({ min: -2, max: 9 })
    expect(range(big)).toBe(6)
    const h = histogram(big, NO_SPEC)!
    expect(h.bins.reduce((s, b) => s + b.count, 0)).toBe(300_000)
    const a = analyze({ n: 1, raw: big.join('\n'), lsl: '0', usl: '10', target: '' })
    expect(a.values).toHaveLength(300_000)
    expect(a.capability).not.toBeNull()
    expect(a.histogram).not.toBeNull()
  })

  it('drops (and reports) an incomplete final subgroup', () => {
    expect(toSubgroups([1, 2, 3, 4, 5, 6, 7], 3)).toEqual({ subgroups: [[1, 2, 3], [4, 5, 6]], dropped: [7] })
    expect(toSubgroups([1, 2, 3], 1).dropped).toEqual([])
    const a = analyze({ n: 3, raw: '1 2 3 2 3 4 1 3 5 2 2 2 9 8', lsl: '0', usl: '10', target: '' })
    expect(a.dropped).toEqual([9, 8])
    expect(a.values).toHaveLength(12)
    expect(a.notes.join(' ')).toMatch(/Dropped 2 values in an incomplete final subgroup/)
    expect(a.capability!.count).toBe(12)
  })

  it('validates the specification', () => {
    expect(validateSpec({ lsl: '25.1', usl: '25.05', target: '' }).errors).toContain('LSL must be less than USL.')
    expect(validateSpec({ lsl: '5', usl: '5', target: '' }).errors).toContain('LSL must be less than USL.')
    expect(validateSpec({ lsl: '', usl: '', target: '' }).errors[0]).toMatch(/at least one specification limit/)
    expect(validateSpec({ lsl: 'abc', usl: '1', target: '' }).errors).toContain('LSL is not a number.')
    expect(validateSpec({ lsl: '0', usl: '1', target: '2' }).errors).toContain('Target must lie between LSL and USL.')
    expect(validateSpec({ lsl: '', usl: '1', target: '' })).toEqual({ spec: { lsl: null, usl: 1, target: null }, errors: [] })
  })

  it('analyze skips capability for an invalid spec but still charts', () => {
    const a = analyze({ n: 1, raw: '10 12 11 13 12', lsl: '20', usl: '10', target: '' })
    expect(a.capability).toBeNull()
    expect(a.chart!.kind).toBe('i-mr')
  })

  it('analyze reports too little data without throwing', () => {
    const a = analyze({ n: 5, raw: '1 2 3', lsl: '0', usl: '5', target: '' })
    expect(a.chart).toBeNull()
    expect(a.capability).toBeNull()
    expect(a.notes.some((n) => /at least 2 complete subgroups/.test(n))).toBe(true)
  })
})

describe('histogram and table helpers', () => {
  it('bins values and spans the spec limits', () => {
    const h = histogram([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], { lsl: 0, usl: 12, target: null }, 5)!
    expect(h.binWidth).toBeCloseTo(1.8, 10)
    expect(h.bins.map((b) => b.count)).toEqual([2, 2, 2, 2, 2])
    expect(h.domainMin).toBeLessThan(0)
    expect(h.domainMax).toBeGreaterThan(12)
    expect(h.curve.length).toBeGreaterThan(10)
    const expectedTotal = h.bins.reduce((s, b) => s + (b.expected ?? 0), 0)
    expect(expectedTotal).toBeGreaterThan(8)
    expect(expectedTotal).toBeLessThanOrEqual(10)
  })

  it('handles identical values without NaN', () => {
    const h = histogram([3, 3, 3], NO_SPEC)!
    expect(h.bins).toHaveLength(1)
    expect(h.bins[0].count).toBe(3)
    expect(h.curve).toEqual([])
    expect(Number.isFinite(h.domainMin) && Number.isFinite(h.domainMax)).toBe(true)
    expect(histogram([], NO_SPEC)).toBeNull()
  })

  it('builds subgroup table rows for X̄-R and I-MR', () => {
    const xr = subgroupRows(xbarRChart([[1, 2, 3], [2, 3, 4]], 3)!)
    expect(xr[1]).toEqual({ Subgroup: 2, x1: 2, x2: 3, x3: 4, Mean: 3, Range: 2 })
    const im = subgroupRows(imrChart([10, 12])!)
    expect(im).toEqual([
      { Point: 1, Value: 10, MR: '' },
      { Point: 2, Value: 12, MR: 2 },
    ])
  })

  it('chooses display digits from input resolution', () => {
    expect(displayDigits([25.005, 24.99])).toBe(4)
    expect(displayDigits([12, 13])).toBe(2)
  })
})

describe('chart axis helpers (visual QA regressions)', () => {
  it('niceTicks gives round ticks covering the range, with matching decimals', () => {
    const x = niceTicks(24.9878, 25.0274, 5)
    expect(x.ticks).toEqual([24.98, 24.99, 25, 25.01, 25.02, 25.03])
    expect(x.decimals).toBe(2)
    expect(x.ticks.map((t) => fmtTick(t, x.decimals))).toEqual(['24.98', '24.99', '25.00', '25.01', '25.02', '25.03'])
    const r = niceTicks(0, 0.0554, 5)
    expect(r.ticks[0]).toBe(0)
    expect(r.ticks[r.ticks.length - 1]).toBeGreaterThanOrEqual(0.0554)
    expect(niceTicks(0, 46, 4, { integer: true }).ticks).toEqual([0, 20, 40, 60])
    expect(niceTicks(0, 3, 4, { integer: true }).ticks).toEqual([0, 1, 2, 3])
    expect(niceTicks(5, 5).ticks.length).toBeGreaterThan(1)
    expect(niceTicks(NaN, 1).ticks).toEqual([0])
  })

  it('labelRows stacks overlapping labels (Target next to Mean) and keeps distant ones on row 0', () => {
    expect(labelRows([{ x: 100, width: 60 }, { x: 600, width: 60 }, { x: 300, width: 40 }, { x: 320, width: 40 }])).toEqual([0, 0, 0, 1])
    expect(labelRows([{ x: 10, width: 20 }, { x: 12, width: 20 }, { x: 14, width: 20 }])).toEqual([0, 1, 2])
  })
})
