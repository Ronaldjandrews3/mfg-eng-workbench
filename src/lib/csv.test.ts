import { toCsv } from './csv'

describe('toCsv', () => {
  it('escapes commas, quotes and newlines', () => {
    const csv = toCsv([{ a: 'x,y', b: 'say "hi"', c: 'l1\nl2', d: null }])
    expect(csv).toBe('a,b,c,d\r\n"x,y","say ""hi""","l1\nl2",')
  })
  it('honours explicit column order and handles no rows', () => {
    expect(toCsv([{ a: 1, b: 2 }], ['b', 'a'])).toBe('b,a\r\n2,1')
    expect(toCsv([])).toBe('')
  })
})
