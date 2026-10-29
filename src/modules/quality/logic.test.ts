import { STORAGE_PREFIX } from '../../lib/storage'
import {
  AP_TABLE, MAX_WHYS, SEED_PFMEA, actionPriority, addCause, addWhy, afterRatings, apCounts, causesByCategory, closeEightD,
  CATEGORIES, completeWhys, detectionColumn, eightDProgress, emptyDraft, filterRows, fishboneLayout, isOverdue, isValidRating,
  newEightD, newFiveWhys, occurrenceBand, parseRating, pfmeaCsvRows, previewDraft, removeCause, removeWhy, rowAfterAp,
  rowToDraft, rpn, sanitizeEightDs, sanitizeFishbones, sanitizePfmea, sanitizeWhys, setDiscipline, severityBand, sortRows,
  toggleLikely, truncate, validateDraft, whysCompletionErrors, wrapText, type ActionPriority, type Fishbone, type PfmeaRow,
} from './logic'
import { summary } from './summary'

function row(over: Partial<PfmeaRow> = {}): PfmeaRow {
  return {
    id: 'r', step: 'OP10', func: '', failureMode: 'FM', effect: '', s: 5, cause: '', o: 5, prevention: '', detectionControls: '',
    d: 5, action: '', owner: '', due: '', status: 'Open', sAfter: null, oAfter: null, dAfter: null, ...over,
  }
}

describe('RPN', () => {
  it('is S × O × D', () => {
    expect(rpn(1, 1, 1)).toBe(1)
    expect(rpn(10, 10, 10)).toBe(1000)
    expect(rpn(8, 5, 3)).toBe(120)
    expect(rpn(7, 6, 2)).toBe(84)
  })
  it('returns null for invalid ratings', () => {
    expect(rpn(0, 5, 5)).toBeNull()
    expect(rpn(5, 11, 5)).toBeNull()
    expect(rpn(5, 5, 2.5)).toBeNull()
    expect(rpn(Number.NaN, 5, 5)).toBeNull()
  })
})

describe('rating validation', () => {
  it('accepts integers 1..10 only', () => {
    for (let n = 1; n <= 10; n++) expect(isValidRating(n)).toBe(true)
    for (const bad of [0, 11, -1, 1.5, Number.NaN, Infinity, '5', null, undefined]) expect(isValidRating(bad)).toBe(false)
  })
  it('parses user input with messages', () => {
    expect(parseRating('7', 'Severity')).toEqual({ value: 7, error: null })
    expect(parseRating(' 10 ', 'Severity')).toEqual({ value: 10, error: null })
    expect(parseRating('0', 'Severity').error).toMatch(/whole number from 1 to 10/)
    expect(parseRating('11', 'Severity').error).toMatch(/whole number from 1 to 10/)
    expect(parseRating('2.5', 'Severity').error).toMatch(/whole number/)
    expect(parseRating('abc', 'Severity').error).toMatch(/whole number/)
    expect(parseRating('1e1', 'Severity').error).toMatch(/whole number/)
    expect(parseRating('', 'Severity').error).toMatch(/required/)
    expect(parseRating('', 'S after', true)).toEqual({ value: null, error: null })
  })
  it('validateDraft reports every bad field and builds a row when valid', () => {
    const bad = validateDraft({ ...emptyDraft(), s: '11', o: '0', d: 'x', dAfter: '12' })
    expect(bad.row).toBeNull()
    expect(Object.keys(bad.errors).sort()).toEqual(['d', 'dAfter', 'failureMode', 'o', 's', 'step'])
    const ok = validateDraft({ ...emptyDraft(), step: 'OP20', failureMode: 'Not seated', s: '8', o: '5', d: '3', oAfter: '2' })
    expect(ok.errors).toEqual({})
    expect(ok.row).toMatchObject({ s: 8, o: 5, d: 3, sAfter: null, oAfter: 2, dAfter: null })
  })
  it('round-trips a row through its draft', () => {
    const r = SEED_PFMEA[0]
    const back = validateDraft(rowToDraft(r)).row
    expect({ ...back, id: r.id }).toEqual(r)
  })
  it('previews RPN and AP only when S/O/D are valid', () => {
    expect(previewDraft({ ...emptyDraft(), s: '9', o: '4', d: '7' })).toEqual({ rpn: 252, ap: 'H' })
    expect(previewDraft({ ...emptyDraft(), s: '9', o: '4', d: '' })).toBeNull()
  })
})

describe('AIAG-VDA Action Priority bands', () => {
  it('maps ratings to bands at every boundary', () => {
    expect([1, 2, 3, 4, 6, 7, 8, 9, 10].map(severityBand)).toEqual(['1', '2-3', '2-3', '4-6', '4-6', '7-8', '7-8', '9-10', '9-10'])
    expect([1, 2, 3, 4, 5, 6, 7, 8, 10].map(occurrenceBand)).toEqual(['1', '2-3', '2-3', '4-5', '4-5', '6-7', '6-7', '8-10', '8-10'])
    expect([1, 2, 4, 5, 6, 7, 10].map(detectionColumn)).toEqual([3, 2, 2, 1, 1, 0, 0])
  })
  it('returns null for invalid ratings', () => {
    expect(actionPriority(0, 5, 5)).toBeNull()
    expect(actionPriority(5, 5, 11)).toBeNull()
  })
})

describe('AIAG-VDA Action Priority table (published values)', () => {
  // [S, O, D, expected, source row of the AIAG-VDA 2019 AP table: "S band | O band | D band"]
  const cases: Array<[number, number, number, ActionPriority, string]> = [
    // ---- S 9-10 ----
    [10, 10, 10, 'H', 'S9-10 | O8-10 | D7-10'],
    [9, 8, 1, 'H', 'S9-10 | O8-10 | D1'],
    [10, 6, 1, 'H', 'S9-10 | O6-7 | D1'],
    [9, 7, 5, 'H', 'S9-10 | O6-7 | D5-6'],
    [9, 5, 2, 'H', 'S9-10 | O4-5 | D2-4'],
    [10, 4, 7, 'H', 'S9-10 | O4-5 | D7-10'],
    [9, 4, 1, 'M', 'S9-10 | O4-5 | D1'],
    [10, 3, 7, 'H', 'S9-10 | O2-3 | D7-10'],
    [9, 2, 5, 'M', 'S9-10 | O2-3 | D5-6'],
    [9, 3, 6, 'M', 'S9-10 | O2-3 | D5-6'],
    [9, 2, 4, 'L', 'S9-10 | O2-3 | D2-4'],
    [10, 2, 1, 'L', 'S9-10 | O2-3 | D1'],
    [10, 1, 10, 'L', 'S9-10 | O1 | D7-10'],
    [10, 1, 1, 'L', 'S9-10 | O1 | D1'],
    // ---- S 7-8 ----
    [8, 10, 1, 'H', 'S7-8 | O8-10 | D1'],
    [7, 8, 7, 'H', 'S7-8 | O8-10 | D7-10'],
    [8, 6, 2, 'H', 'S7-8 | O6-7 | D2-4'],
    [7, 6, 2, 'H', 'S7-8 | O6-7 | D2-4'],
    [7, 7, 1, 'M', 'S7-8 | O6-7 | D1'],
    [8, 5, 7, 'H', 'S7-8 | O4-5 | D7-10'],
    [8, 5, 5, 'M', 'S7-8 | O4-5 | D5-6'],
    [8, 5, 3, 'M', 'S7-8 | O4-5 | D2-4'],
    [7, 4, 1, 'M', 'S7-8 | O4-5 | D1'],
    [8, 3, 8, 'M', 'S7-8 | O2-3 | D7-10'],
    [7, 2, 6, 'M', 'S7-8 | O2-3 | D5-6'],
    [8, 2, 2, 'L', 'S7-8 | O2-3 | D2-4'],
    [7, 3, 1, 'L', 'S7-8 | O2-3 | D1'],
    [8, 1, 10, 'L', 'S7-8 | O1 | D7-10'],
    // ---- S 4-6 ----
    [6, 10, 10, 'H', 'S4-6 | O8-10 | D7-10'],
    [5, 8, 5, 'H', 'S4-6 | O8-10 | D5-6'],
    [4, 9, 4, 'M', 'S4-6 | O8-10 | D2-4'],
    [6, 8, 1, 'M', 'S4-6 | O8-10 | D1'],
    [6, 7, 10, 'M', 'S4-6 | O6-7 | D7-10'],
    [5, 6, 5, 'M', 'S4-6 | O6-7 | D5-6'],
    [4, 6, 2, 'M', 'S4-6 | O6-7 | D2-4'],
    [6, 6, 1, 'L', 'S4-6 | O6-7 | D1'],
    [6, 5, 7, 'M', 'S4-6 | O4-5 | D7-10'],
    [6, 4, 6, 'L', 'S4-6 | O4-5 | D5-6'],
    [5, 4, 2, 'L', 'S4-6 | O4-5 | D2-4'],
    [6, 3, 10, 'L', 'S4-6 | O2-3 | D7-10'],
    [4, 1, 10, 'L', 'S4-6 | O1 | D7-10'],
    // ---- S 2-3 ----
    [3, 10, 10, 'M', 'S2-3 | O8-10 | D7-10'],
    [2, 8, 5, 'M', 'S2-3 | O8-10 | D5-6'],
    [3, 9, 4, 'L', 'S2-3 | O8-10 | D2-4'],
    [3, 8, 1, 'L', 'S2-3 | O8-10 | D1'],
    [3, 7, 10, 'L', 'S2-3 | O6-7 | D7-10'],
    [2, 5, 9, 'L', 'S2-3 | O4-5 | D7-10'],
    [3, 2, 7, 'L', 'S2-3 | O2-3 | D7-10'],
    [2, 1, 1, 'L', 'S2-3 | O1 | D1'],
    // ---- S 1 ----
    [1, 10, 10, 'L', 'S1 | O8-10 | D7-10'],
    [1, 6, 5, 'L', 'S1 | O6-7 | D5-6'],
    [1, 1, 1, 'L', 'S1 | O1 | D1'],
  ]
  it.each(cases)('S=%i O=%i D=%i → %s  (%s)', (s, o, d, expected) => {
    expect(actionPriority(s, o, d)).toBe(expected)
  })

  it('is not an RPN threshold: low RPN can be H and high RPN can be L', () => {
    expect(rpn(9, 4, 1)).toBe(36)
    expect(actionPriority(10, 6, 1)).toBe('H') // RPN 60
    expect(rpn(3, 9, 9)).toBe(243)
    expect(actionPriority(3, 9, 9)).toBe('M') // RPN 243
    expect(actionPriority(1, 10, 10)).toBe('L') // RPN 100
  })

  it('agrees with the encoded table for all 1000 combinations and is monotonic in each rating', () => {
    const rank = { L: 1, M: 2, H: 3 }
    for (let s = 1; s <= 10; s++)
      for (let o = 1; o <= 10; o++)
        for (let d = 1; d <= 10; d++) {
          const ap = actionPriority(s, o, d)!
          expect(ap).toBe(AP_TABLE[severityBand(s)][occurrenceBand(o)][detectionColumn(d)])
          // Raising any single rating never lowers the priority.
          if (s < 10) expect(rank[actionPriority(s + 1, o, d)!]).toBeGreaterThanOrEqual(rank[ap])
          if (o < 10) expect(rank[actionPriority(s, o + 1, d)!]).toBeGreaterThanOrEqual(rank[ap])
          if (d < 10) expect(rank[actionPriority(s, o, d + 1)!]).toBeGreaterThanOrEqual(rank[ap])
        }
  })

  it('encodes a 5×5×4 band grid with 22 H and 16 M cells', () => {
    const cells = Object.values(AP_TABLE).flatMap((byO) => Object.values(byO).flat())
    expect(cells).toHaveLength(100)
    expect(cells.filter((c) => c === 'H')).toHaveLength(22)
    expect(cells.filter((c) => c === 'M')).toHaveLength(16)
  })
})

describe('before/after counts', () => {
  it('counts the seed rows before and after actions', () => {
    // press-fit 8/5/3=M → 8/2/2=L; weld 9/4/7=H (not re-rated); torque 7/6/2=H → O2 → L; leak 6/3/4=L
    expect(apCounts(SEED_PFMEA)).toEqual({ before: { H: 2, M: 1, L: 1 }, after: { H: 1, M: 0, L: 3 } })
  })
  it('blank after-ratings fall back to the original rating', () => {
    const r = row({ s: 9, o: 4, d: 7, dAfter: 2 })
    expect(afterRatings(r)).toEqual({ s: 9, o: 4, d: 2 })
    expect(rowAfterAp(r)).toBe('H') // S9-10 | O4-5 | D2-4
    expect(rowAfterAp(row({ s: 9, o: 4, d: 7, oAfter: 2, dAfter: 2 }))).toBe('L')
  })
  it('handles an empty worksheet', () => {
    expect(apCounts([])).toEqual({ before: { H: 0, M: 0, L: 0 }, after: { H: 0, M: 0, L: 0 } })
  })
})

describe('sorting and filtering', () => {
  const rows = [
    row({ id: 'a', step: 'OP10', s: 5, o: 5, d: 7, status: 'Done', due: '2026-12-01' }), // M (S4-6|O4-5|D7-10), 175
    row({ id: 'b', step: 'OP2', s: 9, o: 4, d: 7, status: 'Open' }), // H, 252
    row({ id: 'c', step: 'OP3', s: 7, o: 6, d: 2, status: 'In progress', due: '2026-11-01' }), // H, 84
    row({ id: 'd', step: 'OP4', s: 2, o: 2, d: 2, status: 'Open', due: '2026-10-01' }), // L, 8
  ]
  const ids = (rs: PfmeaRow[]) => rs.map((r) => r.id)
  it('sorts by AP (ties broken by RPN), both directions', () => {
    expect(ids(sortRows(rows, 'ap', 'desc'))).toEqual(['b', 'c', 'a', 'd'])
    expect(ids(sortRows(rows, 'ap', 'asc'))).toEqual(['d', 'a', 'b', 'c'])
  })
  it('sorts by RPN', () => {
    expect(ids(sortRows(rows, 'rpn', 'desc'))).toEqual(['b', 'a', 'c', 'd'])
    expect(ids(sortRows(rows, 'rpn', 'asc'))).toEqual(['d', 'c', 'a', 'b'])
  })
  it('sorts by status (Open → In progress → Done) and keeps order stable', () => {
    expect(ids(sortRows(rows, 'status', 'asc'))).toEqual(['b', 'd', 'c', 'a'])
  })
  it('sorts by step naturally and by due date with blanks last', () => {
    expect(ids(sortRows(rows, 'step', 'asc'))).toEqual(['b', 'c', 'd', 'a'])
    expect(ids(sortRows(rows, 'due', 'asc'))).toEqual(['d', 'c', 'a', 'b'])
    expect(ids(sortRows(rows, 'due', 'desc'))).toEqual(['a', 'c', 'd', 'b'])
  })
  it('does not mutate the input', () => {
    const copy = [...rows]
    sortRows(rows, 'rpn')
    expect(rows).toEqual(copy)
  })
  it('filters by AP and status', () => {
    expect(ids(filterRows(rows, { ap: 'H', status: 'All' }))).toEqual(['b', 'c'])
    expect(ids(filterRows(rows, { ap: 'All', status: 'Open' }))).toEqual(['b', 'd'])
    expect(ids(filterRows(rows, { ap: 'H', status: 'Open' }))).toEqual(['b'])
    expect(ids(filterRows([row({ id: 'x', s: 9, o: 4, d: 7, oAfter: 1 })], { ap: 'L', status: 'All', apBasis: 'after' }))).toEqual(['x'])
  })
  it('flags overdue open actions', () => {
    expect(isOverdue(rows[3], '2026-10-29')).toBe(true)
    expect(isOverdue(rows[0], '2027-01-01')).toBe(false) // Done
    expect(isOverdue(rows[1], '2026-10-29')).toBe(false) // no due date
  })
})

describe('CSV export rows', () => {
  it('includes RPN/AP and after values only for re-rated rows', () => {
    const [pressFit, weld] = pfmeaCsvRows(SEED_PFMEA)
    expect(pressFit).toMatchObject({ RPN: 120, AP: 'M', 'RPN after': 32, 'AP after': 'L' })
    expect(weld).toMatchObject({ RPN: 252, AP: 'H', 'RPN after': '', 'AP after': '' })
  })
})

describe('storage sanitising', () => {
  it('seeds PFMEA only when nothing was ever saved', () => {
    expect(sanitizePfmea(null)).toHaveLength(SEED_PFMEA.length)
    expect(sanitizePfmea([])).toEqual([])
    expect(sanitizePfmea({ not: 'an array' })).toEqual([])
  })
  it('coerces corrupt rows into valid ones', () => {
    const [r] = sanitizePfmea([{ s: 42, o: '3', d: 'x', status: 'Weird', sAfter: '' }, 'junk', null])
    expect(r).toMatchObject({ s: 10, o: 3, d: 10, status: 'Open', sAfter: null, step: '' })
    expect(sanitizeWhys('nope')).toEqual([])
    expect(sanitizeWhys([{ whys: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] }])[0].whys).toHaveLength(MAX_WHYS)
    expect(sanitizeFishbones([{ causes: [{ category: 'bogus', text: 'x' }] }])[0].causes[0].category).toBe('man')
    expect(sanitizeEightDs([{ disciplines: { D3: { status: 'Complete' } } }])[0].disciplines.D3.status).toBe('Complete')
  })
})

describe('5 Whys', () => {
  it('adds levels up to 7 and keeps at least one', () => {
    let w = ['']
    for (let i = 0; i < 10; i++) w = addWhy(w)
    expect(w).toHaveLength(MAX_WHYS)
    expect(removeWhy(['only'], 0)).toEqual(['only'])
    expect(removeWhy(['a', 'b', 'c'], 1)).toEqual(['a', 'c'])
  })
  it('requires a root cause (and an answered why) before completion', () => {
    const a = newFiveWhys('Rejects up', 'w1', '2026-10-29')
    expect(whysCompletionErrors(a)).toEqual(['Answer at least one "Why?".', 'Root cause must be filled in before marking complete.'])
    const withWhy = { ...a, whys: ['Press depth short'] }
    const res = completeWhys(withWhy)
    expect(res.ok).toBe(false)
    expect(res.value.status).toBe('Open')
    const done = completeWhys({ ...withWhy, rootCause: 'No hard stop on press' })
    expect(done.ok).toBe(true)
    expect(done.value.status).toBe('Complete')
    expect(whysCompletionErrors({ problem: ' ', whys: ['x'], rootCause: 'y' })).toEqual(['Problem statement is required.'])
  })
})

describe('Fishbone', () => {
  const base: Fishbone = { id: 'f', effect: 'Weld porosity', causes: [], created: '' }
  it('adds, toggles and removes causes per category', () => {
    let fb = addCause(base, 'machine', '  Worn contact tip ', 'c1')
    fb = addCause(fb, 'environment', 'Draught from open door', 'c2')
    expect(addCause(fb, 'man', '   ', 'c3')).toBe(fb)
    fb = toggleLikely(fb, 'c1')
    const g = causesByCategory(fb)
    expect(g.machine).toEqual([{ id: 'c1', category: 'machine', text: 'Worn contact tip', likely: true }])
    expect(g.environment).toHaveLength(1)
    expect(g.man).toEqual([])
    expect(removeCause(fb, 'c1').causes.map((c) => c.id)).toEqual(['c2'])
  })
  it('lays out six bones meeting the spine with causes on them', () => {
    let fb = base
    for (let i = 0; i < 7; i++) fb = addCause(fb, 'method', `Cause ${i}`, `m${i}`)
    const L = fishboneLayout(fb)
    expect(L.bones).toHaveLength(6)
    for (const b of L.bones) expect(b.y2).toBe(L.spine.y1)
    const method = L.bones.find((b) => b.category === 'method')!
    expect(method.causes).toHaveLength(5)
    expect(method.more).toBe(2)
    for (const c of method.causes) {
      expect(c.x).toBeGreaterThan(method.x1)
      expect(c.x).toBeLessThan(method.x2)
    }
    expect(L.head.lines).toEqual(['Weld porosity'])
    // Diagram bone uses the same category label as the cards; long causes wrap to two lines, full text kept for the tooltip.
    expect(L.bones.find((b) => b.category === 'environment')!.label).toBe(CATEGORIES.find((c) => c.id === 'environment')!.label)
    const long = fishboneLayout(addCause(base, 'man', 'Welder not trained on new wire feed settings', 'w1')).bones[0].causes[0]
    expect(long.lines).toEqual(['Welder not trained on', 'new wire feed settings'])
    expect(long.full).toBe('Welder not trained on new wire feed settings')
  })
  it('truncates and wraps text', () => {
    expect(truncate('abcdef', 4)).toBe('abc…')
    expect(wrapText('one two three four five', 9, 2)).toEqual(['one two', 'three fo…'])
  })
})

describe('8D', () => {
  it('progress = completed disciplines / 9', () => {
    let r = newEightD('Cracked brackets', 'e1', '2026-10-29')
    expect(eightDProgress(r)).toBe(0)
    r = setDiscipline(r, 'D0', { status: 'Complete' })
    r = setDiscipline(r, 'D1', { status: 'In progress' })
    expect(eightDProgress(r)).toBeCloseTo(1 / 9)
    for (const k of ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8'] as const) r = setDiscipline(r, k, { status: 'Complete' })
    expect(eightDProgress(r)).toBe(1)
  })
  it('can only close when every discipline is complete', () => {
    let r = newEightD('X', 'e1', '2026-10-01')
    const fail = closeEightD(r, '2026-10-29')
    expect(fail.ok).toBe(false)
    expect(fail.errors[0]).toMatch(/missing: D0, D1/)
    for (const k of ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8'] as const) r = setDiscipline(r, k, { status: 'Complete' })
    const ok = closeEightD(r, '2026-10-29')
    expect(ok.value).toMatchObject({ status: 'Closed', closed: '2026-10-29' })
  })
})

describe('summary()', () => {
  it('reflects seed data when storage is empty', () => {
    const tiles = summary()
    expect(tiles.find((t) => t.label === 'High AP failure modes')?.value).toBe('1')
    expect(tiles.find((t) => t.label === 'Open PFMEA actions')?.value).toBe('3')
    expect(tiles.find((t) => t.label === 'Open 8D reports')?.value).toBe('0')
  })
  it('never throws on corrupt storage', () => {
    localStorage.setItem(STORAGE_PREFIX + 'quality.pfmea', '{broken json')
    localStorage.setItem(STORAGE_PREFIX + 'quality.8d', '"a string"')
    localStorage.setItem(STORAGE_PREFIX + 'quality.whys', '[1,2,null]')
    expect(() => summary()).not.toThrow()
    localStorage.setItem(STORAGE_PREFIX + 'quality.pfmea', '{"x":1}')
    expect(summary().find((t) => t.label === 'High AP failure modes')?.value).toBe('0')
  })
  it('counts open 8D reports', () => {
    localStorage.setItem(STORAGE_PREFIX + 'quality.8d', JSON.stringify([{ title: 'a', status: 'Open' }, { title: 'b', status: 'Closed' }]))
    expect(summary().find((t) => t.label === 'Open 8D reports')?.value).toBe('1')
  })
})
