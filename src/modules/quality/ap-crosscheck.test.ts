import { actionPriority } from './logic'
// Independent encoding of the AIAG-VDA PFMEA AP table; columns are D 7-10, 5-6, 2-4, 1.
const T: Record<string, Record<string, string>> = {
  '9-10': { '8-10': 'HHHH', '6-7': 'HHHH', '4-5': 'HHHM', '2-3': 'HMLL', '1': 'LLLL' },
  '7-8': { '8-10': 'HHHH', '6-7': 'HHHM', '4-5': 'HMMM', '2-3': 'MMLL', '1': 'LLLL' },
  '4-6': { '8-10': 'HHMM', '6-7': 'MMML', '4-5': 'MLLL', '2-3': 'LLLL', '1': 'LLLL' },
  '2-3': { '8-10': 'MMLL', '6-7': 'LLLL', '4-5': 'LLLL', '2-3': 'LLLL', '1': 'LLLL' },
  '1': { '8-10': 'LLLL', '6-7': 'LLLL', '4-5': 'LLLL', '2-3': 'LLLL', '1': 'LLLL' },
}
const sb = (s: number) => (s >= 9 ? '9-10' : s >= 7 ? '7-8' : s >= 4 ? '4-6' : s >= 2 ? '2-3' : '1')
const ob = (o: number) => (o >= 8 ? '8-10' : o >= 6 ? '6-7' : o >= 4 ? '4-5' : o >= 2 ? '2-3' : '1')
const dc = (d: number) => (d >= 7 ? 0 : d >= 5 ? 1 : d >= 2 ? 2 : 3)
it('AP matches independent table for all 1000 combinations', () => {
  const bad: string[] = []
  for (let s = 1; s <= 10; s++) for (let o = 1; o <= 10; o++) for (let d = 1; d <= 10; d++) {
    const want = T[sb(s)][ob(o)][dc(d)]
    if (actionPriority(s, o, d) !== want) bad.push(`S${s} O${o} D${d}: got ${actionPriority(s, o, d)} want ${want}`)
  }
  expect(bad).toEqual([])
})
