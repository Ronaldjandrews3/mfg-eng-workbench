import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { STORAGE_PREFIX } from '../../lib/storage'
import SpcPage from './index'
import { SAMPLE_DATASETS } from './model'
import { analyze, fmtIndex } from './stats'
import { summary } from './summary'

// Recharts warns that its container has zero size in jsdom; charts are verified via the numbers instead.
const realWarn = console.warn
beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => {
    if (typeof args[0] === 'string' && args[0].includes('of chart should be greater than 0')) return
    realWarn(...args)
  })
})
afterEach(() => vi.restoreAllMocks())

const cpkGroup = () => screen.getByRole('group', { name: 'Cpk' })

describe('SpcPage', () => {
  it('shows a Cpk value for the sample dataset on first load', () => {
    render(<SpcPage />)
    const expected = analyze(SAMPLE_DATASETS[0]).capability!.cpk
    expect(expected).not.toBeNull()
    expect(within(cpkGroup()).getByText(fmtIndex(expected))).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /X̄ chart/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /R chart/ })).toBeInTheDocument()
    expect(screen.getByText(/125 values read · 25 subgroups of 5 analysed/)).toBeInTheDocument()
  })

  it('updates results when new data is pasted, and reports junk tokens', async () => {
    const user = userEvent.setup()
    render(<SpcPage />)
    const before = cpkGroup().querySelector('.stat-value')?.textContent
    const raw = '25.010 25.012 25.008 25.011 25.009\n25.013 25.010 25.012 25.009 25.011\n25.012 25.011 25.010 25.013 25.008 oops'
    const textarea = screen.getByLabelText('Measurements')
    await user.clear(textarea)
    await user.click(textarea)
    await user.paste(raw)

    const expected = analyze({ ...SAMPLE_DATASETS[0], raw }).capability!.cpk
    expect(fmtIndex(expected)).not.toBe(before)
    expect(within(cpkGroup()).getByText(fmtIndex(expected))).toBeInTheDocument()
    expect(screen.getByText(/15 values read · 3 subgroups of 5 analysed/)).toBeInTheDocument()
    expect(screen.getByText(/Ignored 1 non-numeric token: oops/)).toBeInTheDocument()
  })

  it('warns when pasted numbers look like they use thousands separators', async () => {
    const user = userEvent.setup()
    render(<SpcPage />)
    const textarea = screen.getByLabelText('Measurements')
    await user.clear(textarea)
    await user.click(textarea)
    await user.paste('1,234.5\n1,240.1\n1,236.0')
    const alerts = screen.getAllByRole('alert').map((a) => a.textContent ?? '')
    expect(alerts.some((t) => /thousands separators/.test(t) && /"1,234\.5" → 1 and 234\.5/.test(t))).toBe(true)
  })

  it('renders a very large paste without crashing', async () => {
    const user = userEvent.setup()
    render(<SpcPage />)
    const textarea = screen.getByLabelText('Measurements')
    await user.clear(textarea)
    await user.selectOptions(screen.getByLabelText('Subgroup size (n)'), '1')
    await user.click(textarea)
    await user.paste(Array.from({ length: 150_000 }, (_, i) => String(10 + (i % 7) / 100)).join('\n'))
    expect(screen.getByText(/150000 values read/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Individuals (I) chart' })).toBeInTheDocument()
  })

  it('switches to an I-MR chart when n is set to 1', async () => {
    const user = userEvent.setup()
    render(<SpcPage />)
    await user.selectOptions(screen.getByLabelText('Subgroup size (n)'), '1')
    expect(screen.getByRole('heading', { name: 'Individuals (I) chart' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Moving range (MR) chart' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /X̄ chart/ })).not.toBeInTheDocument()
    expect(screen.getByText(/125 individual points analysed/)).toBeInTheDocument()
  })

  it('shows a validation message when LSL ≥ USL and hides capability', async () => {
    const user = userEvent.setup()
    render(<SpcPage />)
    const lsl = screen.getByLabelText('LSL')
    await user.clear(lsl)
    await user.type(lsl, '25.1')
    expect(screen.getByRole('alert')).toHaveTextContent('LSL must be less than USL.')
    expect(screen.queryByRole('group', { name: 'Cpk' })).not.toBeInTheDocument()
  })

  it('reports a dropped incomplete subgroup', async () => {
    const user = userEvent.setup()
    render(<SpcPage />)
    const textarea = screen.getByLabelText('Measurements')
    await user.clear(textarea)
    await user.click(textarea)
    await user.paste('1 2 3 4 5 6 7 8 9 10 11 12')
    expect(screen.getByText(/Dropped 2 values in an incomplete final subgroup/)).toBeInTheDocument()
  })

  it('lists run-rule violations with point numbers', async () => {
    const user = userEvent.setup()
    render(<SpcPage />)
    await user.click(screen.getByRole('tab', { name: 'Run rules' }))
    const a = analyze(SAMPLE_DATASETS[0])
    const r1 = a.rules.find((r) => r.rule === 1)!
    expect(r1.indices.length).toBeGreaterThan(0)
    const row = screen.getByText(/One point beyond 3σ/).closest('tr')!
    expect(row).toHaveTextContent(r1.indices.map((i) => i + 1).join(', '))
  })

  it('adds, renames, persists and deletes datasets', async () => {
    const user = userEvent.setup()
    render(<SpcPage />)
    await user.click(screen.getByRole('button', { name: 'New dataset' }))
    const name = screen.getByLabelText('Dataset name')
    expect(name).toHaveValue('Dataset 3')
    await user.clear(name)
    await user.type(name, 'Bore depth')
    expect(screen.getByRole('option', { name: 'Bore depth' })).toBeInTheDocument()
    const stored = JSON.parse(localStorage.getItem(`${STORAGE_PREFIX}spc.datasets`) ?? '[]') as { name: string }[]
    expect(stored.map((d) => d.name)).toContain('Bore depth')

    await user.click(screen.getByRole('button', { name: 'Delete dataset Bore depth' }))
    expect(screen.queryByRole('option', { name: 'Bore depth' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Active dataset')).toHaveValue(SAMPLE_DATASETS[0].id)
  })

  it('shows the subgroup table with an export button', async () => {
    const user = userEvent.setup()
    render(<SpcPage />)
    await user.click(screen.getByRole('tab', { name: 'Subgroup table' }))
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(26) // header + 25 subgroups
  })
})

describe('summary()', () => {
  it('reports dataset count, latest Cpk with tone and out-of-control count from sample data', () => {
    const tiles = summary()
    const a = analyze(SAMPLE_DATASETS[0])
    expect(tiles[0]).toMatchObject({ label: 'SPC datasets', value: '2' })
    expect(tiles[1]).toMatchObject({ label: 'Latest Cpk', value: fmtIndex(a.capability!.cpk), tone: 'good' })
    expect(tiles[2]).toMatchObject({ label: 'Out-of-control points', value: String(a.oocIndices.length), tone: 'bad' })
  })

  it('never throws on corrupt storage', () => {
    localStorage.setItem(`${STORAGE_PREFIX}spc.datasets`, '{not json')
    expect(() => summary()).not.toThrow()
    localStorage.setItem(`${STORAGE_PREFIX}spc.datasets`, JSON.stringify([{ id: 'x', raw: 'a b', lsl: 9, usl: 1, n: 99 }]))
    const tiles = summary()
    expect(tiles[0].value).toBe('1')
    expect(tiles[1].value).toBe('—')
  })
})
