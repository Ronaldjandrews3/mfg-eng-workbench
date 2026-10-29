import { fmt, fmtPct } from './format'

describe('format', () => {
  it('formats finite numbers and dashes the rest', () => {
    expect(fmt(1.23456, 2)).toBe('1.23')
    expect(fmt(NaN)).toBe('—')
    expect(fmt(null)).toBe('—')
    expect(fmtPct(0.8523)).toBe('85.2%')
    expect(fmtPct(Infinity)).toBe('—')
  })
})
