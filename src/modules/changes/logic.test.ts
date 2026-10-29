import {
  ECN_STATUSES,
  attainment,
  canTransition,
  carryOverEquipment,
  carryOverIssues,
  createEcn,
  deleteEcn,
  filterEcns,
  isDateKey,
  isOverdue,
  issueEcnNumber,
  localDateKey,
  markDone,
  nextStatuses,
  parsePartNumbers,
  reopen,
  sanitizeActions,
  sanitizeCounters,
  sanitizeEcns,
  sanitizeHandovers,
  seedEcns,
  sortActions,
  sortHandovers,
  transitionEcn,
  type ActionItem,
  type Ecn,
  type EcnDraft,
  type EcnStatus,
  type Handover,
} from './logic'

const draft: EcnDraft = {
  title: 'Test change',
  partNumbers: ['P-1'],
  revFrom: 'A',
  revTo: 'B',
  reason: 'Quality',
  description: '',
  affectedDocs: ['Drawing'],
  requester: 'Me',
  priority: 'Low',
  effectivity: 'use-up',
  effectiveDate: '',
}

const d = (y: number, m: number, day: number, h = 12, min = 0) => new Date(y, m - 1, day, h, min)

function makeEcn(status: EcnStatus, number = 'ECN-2026-001'): Ecn {
  return { ...draft, id: 'x', number, status, history: [], createdAt: '' }
}

describe('ECN numbering', () => {
  it('starts at 001 and increments within a year', () => {
    const now = d(2026, 5, 1)
    const a = issueEcnNumber({}, [], now)
    expect(a.number).toBe('ECN-2026-001')
    const b = issueEcnNumber(a.counters, [{ number: a.number }], now)
    expect(b.number).toBe('ECN-2026-002')
    expect(b.counters).toEqual({ 2026: 2 })
  })

  it('pads to three digits and keeps growing past 999', () => {
    expect(issueEcnNumber({ 2026: 41 }, [], d(2026, 1, 1)).number).toBe('ECN-2026-042')
    expect(issueEcnNumber({ 2026: 999 }, [], d(2026, 1, 1)).number).toBe('ECN-2026-1000')
  })

  it('rolls over to 001 in a new local year and keeps the old year counter', () => {
    const counters = { 2026: 17 }
    const dec31 = issueEcnNumber(counters, [], d(2026, 12, 31, 23, 59))
    expect(dec31.number).toBe('ECN-2026-018')
    const jan1 = issueEcnNumber(dec31.counters, [], d(2027, 1, 1, 0, 1))
    expect(jan1.number).toBe('ECN-2027-001')
    expect(jan1.counters).toEqual({ 2026: 18, 2027: 1 })
  })

  it('never reuses a number after delete (gap stays)', () => {
    const now = d(2026, 3, 3)
    let counters = {}
    let ecns: Ecn[] = []
    for (let i = 0; i < 3; i++) {
      const r = createEcn(draft, counters, ecns, now, `id${i}`)
      ecns = [...ecns, r.ecn]
      counters = r.counters
    }
    expect(ecns.map((e) => e.number)).toEqual(['ECN-2026-001', 'ECN-2026-002', 'ECN-2026-003'])
    const del = deleteEcn(ecns, counters, 'id2') // delete the newest one, 003
    expect(del.ecns).toHaveLength(2)
    const next = createEcn(draft, del.counters, del.ecns, now, 'id3')
    expect(next.ecn.number).toBe('ECN-2026-004')
  })

  it('never reuses a number even if counters were lost (falls back to existing max)', () => {
    expect(issueEcnNumber({}, [{ number: 'ECN-2026-007' }, { number: 'ECN-2025-020' }], d(2026, 6, 1)).number).toBe('ECN-2026-008')
  })

  it('deleting with empty counters still records the deleted number', () => {
    const ecns = [makeEcn('Draft', 'ECN-2026-005')]
    const del = deleteEcn(ecns, {}, 'x')
    expect(issueEcnNumber(del.counters, del.ecns, d(2026, 1, 2)).number).toBe('ECN-2026-006')
  })

  it('createEcn starts in Draft with a creation history entry', () => {
    const now = d(2026, 2, 2)
    const { ecn } = createEcn(draft, {}, [], now, 'id')
    expect(ecn.status).toBe('Draft')
    expect(ecn.history).toEqual([{ at: now.toISOString(), from: null, to: 'Draft', comment: 'Created' }])
  })
})

describe('ECN workflow', () => {
  const allowed: Array<[EcnStatus, EcnStatus]> = [
    ['Draft', 'Submitted'],
    ['Submitted', 'Under review'],
    ['Under review', 'Approved'],
    ['Under review', 'Rejected'],
    ['Approved', 'Implemented'],
    ['Implemented', 'Closed'],
    ['Rejected', 'Closed'],
  ]

  it.each(allowed)('allows %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true)
    expect(nextStatuses(from)).toContain(to)
  })

  it('allows exactly the listed transitions (every other pair is refused)', () => {
    const ok = new Set(allowed.map(([a, b]) => `${a}>${b}`))
    for (const from of ECN_STATUSES) for (const to of ECN_STATUSES) expect(canTransition(from, to)).toBe(ok.has(`${from}>${to}`))
  })

  it.each<[EcnStatus, EcnStatus]>([
    ['Draft', 'Approved'],
    ['Draft', 'Closed'],
    ['Submitted', 'Approved'],
    ['Under review', 'Implemented'],
    ['Rejected', 'Implemented'],
    ['Rejected', 'Approved'],
    ['Approved', 'Closed'],
    ['Closed', 'Draft'],
    ['Implemented', 'Draft'],
    ['Draft', 'Draft'],
  ])('refuses %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false)
    expect(() => transitionEcn(makeEcn(from), to, new Date(), 'c')).toThrow(/Cannot move/)
  })

  it('Closed is terminal', () => {
    expect(nextStatuses('Closed')).toEqual([])
  })

  it('rejection requires a non-blank comment', () => {
    const e = makeEcn('Under review')
    expect(() => transitionEcn(e, 'Rejected', new Date())).toThrow(/comment is required/)
    expect(() => transitionEcn(e, 'Rejected', new Date(), '   ')).toThrow(/comment is required/)
    expect(transitionEcn(e, 'Rejected', new Date(), 'Cost not justified').status).toBe('Rejected')
  })

  it('appends a dated history entry and does not mutate the input', () => {
    const e = makeEcn('Draft')
    const t1 = d(2026, 4, 1, 8)
    const t2 = d(2026, 4, 2, 9)
    const s = transitionEcn(e, 'Submitted', t1)
    const r = transitionEcn(s, 'Under review', t2, '  please check tooling  ')
    expect(e.history).toEqual([])
    expect(r.history).toEqual([
      { at: t1.toISOString(), from: 'Draft', to: 'Submitted' },
      { at: t2.toISOString(), from: 'Submitted', to: 'Under review', comment: 'please check tooling' },
    ])
  })

  it('walks the full happy path', () => {
    let e = makeEcn('Draft')
    for (const to of ['Submitted', 'Under review', 'Approved', 'Implemented', 'Closed'] as const) e = transitionEcn(e, to, new Date())
    expect(e.status).toBe('Closed')
    expect(e.history).toHaveLength(5)
  })
})

describe('ECN helpers', () => {
  it('filters by query, status and priority', () => {
    const { ecns } = seedEcns(d(2026, 1, 1))
    expect(filterEcns(ecns, { query: '', status: 'All', priority: 'All' })).toHaveLength(3)
    expect(filterEcns(ecns, { query: 'hsg-7731', status: 'All', priority: 'All' }).map((e) => e.number)).toEqual(['ECN-2026-003'])
    expect(filterEcns(ecns, { query: '', status: 'Approved', priority: 'All' })).toHaveLength(1)
    expect(filterEcns(ecns, { query: '', status: 'All', priority: 'Critical' })[0].title).toMatch(/guard/)
  })

  it('parses part numbers', () => {
    expect(parsePartNumbers(' A-1, B-2;A-1\nC-3 ,, ')).toEqual(['A-1', 'B-2', 'C-3'])
  })

  it('seeds three ECNs for the current year with a matching counter', () => {
    const s = seedEcns(d(2027, 6, 1))
    expect(s.ecns.map((e) => e.number)).toEqual(['ECN-2027-001', 'ECN-2027-002', 'ECN-2027-003'])
    expect(s.counters).toEqual({ 2027: 3 })
  })
})

describe('production attainment', () => {
  it('computes produced / target', () => {
    expect(attainment(950, 1000)).toBeCloseTo(0.95)
    expect(attainment(1100, 1000)).toBeCloseTo(1.1)
    expect(attainment(0, 500)).toBe(0)
  })
  it('returns null when it cannot be computed', () => {
    expect(attainment(100, 0)).toBeNull()
    expect(attainment(100, null)).toBeNull()
    expect(attainment(null, 100)).toBeNull()
    expect(attainment(100, -5)).toBeNull()
    expect(attainment(NaN, 100)).toBeNull()
  })
})

function ho(p: Partial<Handover>): Handover {
  return {
    id: Math.random().toString(36),
    date: '2026-10-01',
    shift: 'A',
    line: 'Line 1',
    author: '',
    safetyFlag: false,
    safetyNotes: '',
    qualityIssues: '',
    produced: null,
    target: null,
    equipment: [],
    openIssues: [],
    nextShiftNotes: '',
    createdAt: '2026-10-01T00:00:00.000Z',
    ...p,
  }
}

describe('handover carry-over', () => {
  const list = [
    ho({ line: 'Line 1', date: '2026-10-01', shift: 'C', openIssues: ['old L1'] }),
    ho({ line: 'Line 1', date: '2026-10-02', shift: 'A', openIssues: ['newest L1 a', 'newest L1 b'], equipment: [{ machine: 'P-14', status: 'Down', note: 'hydraulic leak' }, { machine: 'W-2', status: 'Running', note: 'ok' }] }),
    ho({ line: 'Line 2', date: '2026-10-03', shift: 'B', openIssues: ['L2 only'] }),
  ]

  it('carries issues from the most recent handover of the same line only', () => {
    expect(carryOverIssues(list, 'Line 1')).toEqual(['newest L1 a', 'newest L1 b'])
    expect(carryOverIssues(list, 'Line 2')).toEqual(['L2 only'])
  })

  it('matches lines case- and whitespace-insensitively', () => {
    expect(carryOverIssues(list, '  line 1 ')).toEqual(['newest L1 a', 'newest L1 b'])
  })

  it('returns nothing for an unknown or blank line', () => {
    expect(carryOverIssues(list, 'Line 9')).toEqual([])
    expect(carryOverIssues(list, '')).toEqual([])
  })

  it('later shift on the same date wins', () => {
    const l = [ho({ date: '2026-10-05', shift: 'A', openIssues: ['A'] }), ho({ date: '2026-10-05', shift: 'C', openIssues: ['C'] }), ho({ date: '2026-10-05', shift: 'B', openIssues: ['B'] })]
    expect(carryOverIssues(l, 'Line 1')).toEqual(['C'])
    expect(sortHandovers(l).map((h) => h.shift)).toEqual(['C', 'B', 'A'])
  })

  it('carries equipment, clearing notes on running machines', () => {
    expect(carryOverEquipment(list, 'Line 1')).toEqual([
      { machine: 'P-14', status: 'Down', note: 'hydraulic leak' },
      { machine: 'W-2', status: 'Running', note: '' },
    ])
  })
})

describe('action items: overdue', () => {
  const item = (p: Partial<ActionItem>): ActionItem => ({ id: 'a', title: 't', owner: '', due: '', source: 'Other', ecnNumber: '', status: 'Open', createdAt: '', ...p })
  const now = d(2026, 10, 29, 10)

  it('due today is not overdue (even late in the day)', () => {
    expect(isOverdue(item({ due: '2026-10-29' }), now)).toBe(false)
    expect(isOverdue(item({ due: '2026-10-29' }), d(2026, 10, 29, 23, 59))).toBe(false)
  })

  it('due yesterday is overdue (even just after midnight)', () => {
    expect(isOverdue(item({ due: '2026-10-28' }), now)).toBe(true)
    expect(isOverdue(item({ due: '2026-10-28' }), d(2026, 10, 29, 0, 1))).toBe(true)
  })

  it('done is never overdue', () => {
    expect(isOverdue(item({ due: '2020-01-01', status: 'Done' }), now)).toBe(false)
  })

  it('no / invalid due date is not overdue', () => {
    expect(isOverdue(item({ due: '' }), now)).toBe(false)
    expect(isOverdue(item({ due: 'soon' }), now)).toBe(false)
    expect(isOverdue(item({ due: '2026-02-30' }), now)).toBe(false)
  })

  it('crosses month and year boundaries', () => {
    expect(isOverdue(item({ due: '2026-12-31' }), d(2027, 1, 1, 0, 0))).toBe(true)
    expect(isOverdue(item({ due: '2027-01-01' }), d(2026, 12, 31, 23, 59))).toBe(false)
  })

  it('uses the local calendar date, not UTC', () => {
    expect(localDateKey(d(2026, 3, 9, 23, 59))).toBe('2026-03-09')
    expect(localDateKey(d(2026, 3, 9, 0, 0))).toBe('2026-03-09')
    expect(isDateKey('2026-02-28')).toBe(true)
    expect(isDateKey('2026-2-28')).toBe(false)
  })

  it('sorts open first by due date, no-date last, done at the end', () => {
    const sorted = sortActions([
      item({ id: '1', title: 'done', due: '2020-01-01', status: 'Done' }),
      item({ id: '2', title: 'nodate', due: '' }),
      item({ id: '3', title: 'later', due: '2026-12-01' }),
      item({ id: '4', title: 'early', due: '2026-01-01' }),
    ])
    expect(sorted.map((s) => s.title)).toEqual(['early', 'later', 'nodate', 'done'])
  })

  it('mark done / reopen', () => {
    const done = markDone(item({ due: '2020-01-01' }), now)
    expect(done.status).toBe('Done')
    expect(done.doneAt).toBe(now.toISOString())
    const again = reopen(done)
    expect(again.status).toBe('Open')
    expect(isOverdue(again, now)).toBe(true)
  })
})

describe('sanitisers', () => {
  it('return empty collections for corrupt input', () => {
    for (const bad of [null, undefined, 42, 'x', { a: 1 }]) {
      expect(sanitizeEcns(bad)).toEqual([])
      expect(sanitizeHandovers(bad)).toEqual([])
      expect(sanitizeActions(bad)).toEqual([])
    }
    expect(sanitizeCounters(['x'])).toEqual({})
    expect(sanitizeCounters({ 2026: 4, foo: 1, 2025: 'x' })).toEqual({ 2026: 4 })
  })

  it('drop malformed records and repair fields', () => {
    const ecns = sanitizeEcns([null, { id: 'a' }, { id: 'b', number: 'ECN-2026-001', status: 'Bogus', priority: 'Urgent', partNumbers: ['x', 3] }])
    expect(ecns).toHaveLength(1)
    expect(ecns[0]).toMatchObject({ status: 'Draft', priority: 'Medium', partNumbers: ['x'], history: [] })
    expect(sanitizeHandovers([{ id: 'h', produced: 'many', shift: 'Z' }])[0]).toMatchObject({ produced: null, shift: 'A', openIssues: [] })
    expect(sanitizeActions([{ id: 'a', status: 'weird' }])[0].status).toBe('Open')
  })
})
