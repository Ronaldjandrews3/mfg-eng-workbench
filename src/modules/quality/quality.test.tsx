import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import QualityPage from './index'

function rowFor(failureMode: string): HTMLTableRowElement {
  return screen.getByRole('button', { name: `Edit ${failureMode}` }).closest('tr') as HTMLTableRowElement
}
function cell(tr: HTMLElement, col: string): string {
  return tr.querySelector(`[data-col="${col}"]`)?.textContent ?? ''
}

async function openTab(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('tab', { name }))
}

describe('Quality page', () => {
  it('shows the four tabs and seeded PFMEA rows on first load', () => {
    render(<QualityPage />)
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['PFMEA', '5 Whys', 'Fishbone', '8D Reports'])
    expect(screen.getByRole('table', { name: 'PFMEA rows' })).toBeInTheDocument()
    expect(within(screen.getByRole('table', { name: 'PFMEA rows' })).getAllByRole('row')).toHaveLength(5) // header + 4 seeds
  })

  it('adds a PFMEA row and shows its RPN and AP badge', async () => {
    const user = userEvent.setup()
    render(<QualityPage />)
    await user.click(screen.getByRole('button', { name: 'Add failure mode' }))
    await user.type(screen.getByLabelText('Process step'), 'OP60 Rivet cover')
    await user.type(screen.getByLabelText('Failure mode'), 'Rivet head cracked')
    await user.type(screen.getByLabelText('Severity (S)'), '9')
    await user.type(screen.getByLabelText('Occurrence (O)'), '4')
    await user.type(screen.getByLabelText('Detection (D)'), '7')
    expect(screen.getByTestId('preview-rpn')).toHaveTextContent('252')
    await user.click(screen.getByRole('button', { name: 'Save row' }))

    const tr = rowFor('Rivet head cracked')
    expect(cell(tr, 'rpn')).toBe('252')
    expect(cell(tr, 'ap')).toBe('H') // S9-10 | O4-5 | D7-10
    expect(screen.getByTestId('count-before-H')).toHaveTextContent('3')
  })

  it('editing a rating updates RPN, AP and the counts', async () => {
    const user = userEvent.setup()
    render(<QualityPage />)
    expect(cell(rowFor('Bolt missed or under-torqued'), 'ap')).toBe('H') // 7/6/2
    expect(screen.getByTestId('count-before-H')).toHaveTextContent('2')

    await user.click(screen.getByRole('button', { name: 'Edit Bolt missed or under-torqued' }))
    const occ = screen.getByLabelText('Occurrence (O)')
    await user.clear(occ)
    await user.type(occ, '2')
    await user.click(screen.getByRole('button', { name: 'Save row' }))

    const tr = rowFor('Bolt missed or under-torqued')
    expect(cell(tr, 'o')).toBe('2')
    expect(cell(tr, 'rpn')).toBe('28')
    expect(cell(tr, 'ap')).toBe('L') // S7-8 | O2-3 | D2-4
    expect(screen.getByTestId('count-before-H')).toHaveTextContent('1')
  })

  it('rejects an out-of-range rating with an error and does not save', async () => {
    const user = userEvent.setup()
    render(<QualityPage />)
    await user.click(screen.getByRole('button', { name: 'Add failure mode' }))
    await user.type(screen.getByLabelText('Process step'), 'OP70')
    await user.type(screen.getByLabelText('Failure mode'), 'Bad rating row')
    await user.type(screen.getByLabelText('Severity (S)'), '11')
    await user.type(screen.getByLabelText('Occurrence (O)'), '3')
    await user.type(screen.getByLabelText('Detection (D)'), '3')
    await user.click(screen.getByRole('button', { name: 'Save row' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Severity must be a whole number from 1 to 10')
    expect(screen.getByLabelText('Severity (S)')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('button', { name: 'Edit Bad rating row' })).not.toBeInTheDocument()

    const sev = screen.getByLabelText('Severity (S)')
    await user.clear(sev)
    await user.type(sev, '5')
    await user.click(screen.getByRole('button', { name: 'Save row' }))
    expect(cell(rowFor('Bad rating row'), 'rpn')).toBe('45')
  })

  it('filters the worksheet by Action Priority', async () => {
    const user = userEvent.setup()
    render(<QualityPage />)
    await user.selectOptions(screen.getByLabelText('Filter by AP'), 'H')
    const rows = within(screen.getByRole('table', { name: 'PFMEA rows' })).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    for (const r of rows) expect(cell(r, 'ap')).toBe('H')
  })

  it('creates a 5 Whys analysis, lists it, and requires a root cause to complete', async () => {
    const user = userEvent.setup()
    render(<QualityPage />)
    await openTab(user, '5 Whys')
    await user.type(screen.getByLabelText('Problem statement'), 'Press-fit rejects up to 1.8%')
    await user.click(screen.getByRole('button', { name: 'Create analysis' }))
    expect(within(screen.getByRole('list', { name: '5 Whys analyses' })).getByText('Press-fit rejects up to 1.8%')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Why 1'), 'Bearing not seated')
    await user.click(screen.getByRole('button', { name: 'Add why' }))
    await user.type(screen.getByLabelText('Why 2'), 'Stroke set wrong at changeover')
    await user.click(screen.getByRole('button', { name: 'Mark complete' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Root cause must be filled in')

    await user.type(screen.getByLabelText('Root cause'), 'No hard stop on press')
    await user.click(screen.getByRole('button', { name: 'Mark complete' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reopen' })).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: '5 Whys analyses' })).getByText('Complete')).toBeInTheDocument()
  })

  it('adds a fishbone cause and shows it in the list fallback and the diagram', async () => {
    const user = userEvent.setup()
    render(<QualityPage />)
    await openTab(user, 'Fishbone')
    await user.type(screen.getByLabelText('Problem / effect'), 'Weld porosity')
    await user.click(screen.getByRole('button', { name: 'Create diagram' }))
    await user.type(screen.getByLabelText('New Machine cause'), 'Worn contact tip')
    await user.click(screen.getByRole('button', { name: 'Add Machine cause' }))

    const list = screen.getByRole('list', { name: 'Machine causes' })
    expect(within(list).getByText('Worn contact tip')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Fishbone diagram: Weld porosity/ })).toHaveTextContent('Worn contact tip')

    await user.click(within(list).getByRole('checkbox'))
    expect(within(list).getByText('Likely root cause')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Likely root causes: Worn contact tip/ })).toBeInTheDocument()
  })

  it('updates 8D progress when a discipline is marked complete', async () => {
    const user = userEvent.setup()
    render(<QualityPage />)
    await openTab(user, '8D Reports')
    await user.type(screen.getByLabelText('Report title'), 'Cracked brackets #4471')
    await user.click(screen.getByRole('button', { name: 'Create report' }))
    expect(screen.getByTestId('eightd-progress')).toHaveTextContent('0%')

    await user.selectOptions(screen.getByLabelText('D0 status'), 'Complete')
    expect(screen.getByTestId('eightd-progress')).toHaveTextContent('11%')
    expect(screen.getByRole('progressbar', { name: '8D progress' })).toHaveAttribute('aria-valuenow', '11')
    await user.selectOptions(screen.getByLabelText('D1 status'), 'Complete')
    expect(screen.getByTestId('eightd-progress')).toHaveTextContent('22%')

    await user.click(screen.getByRole('button', { name: 'Close report' }))
    expect(screen.getByRole('alert')).toHaveTextContent('All disciplines must be complete')
  })

  it('persists data and the active tab across remount', async () => {
    const user = userEvent.setup()
    const first = render(<QualityPage />)
    await user.click(screen.getByRole('button', { name: 'Add failure mode' }))
    await user.type(screen.getByLabelText('Process step'), 'OP80')
    await user.type(screen.getByLabelText('Failure mode'), 'Persisted mode')
    await user.type(screen.getByLabelText('Severity (S)'), '4')
    await user.type(screen.getByLabelText('Occurrence (O)'), '4')
    await user.type(screen.getByLabelText('Detection (D)'), '4')
    await user.click(screen.getByRole('button', { name: 'Save row' }))
    await openTab(user, '5 Whys')
    await user.type(screen.getByLabelText('Problem statement'), 'Remembered problem')
    await user.click(screen.getByRole('button', { name: 'Create analysis' }))
    first.unmount()

    render(<QualityPage />)
    expect(screen.getByRole('tab', { name: '5 Whys' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Remembered problem')).toBeInTheDocument()
    await openTab(user, 'PFMEA')
    expect(cell(rowFor('Persisted mode'), 'rpn')).toBe('64')
  })
})
