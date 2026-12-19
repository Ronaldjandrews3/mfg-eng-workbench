import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { readStored } from '../../lib/storage'
import { dayKey } from './analysis'
import DowntimePage from './index'
import { EVENTS_KEY } from './summary'

const today = dayKey(new Date())

function setDateTime(label: string, value: string) {
  // jsdom + user-event cannot type partial datetime-local values, so set the full value at once.
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

async function addEvent(user: ReturnType<typeof userEvent.setup>, o: { machine: string; line: string; category: string; start: string; end: string; reason?: string }) {
  const form = screen.getByRole('form', { name: 'Log downtime event' })
  const f = within(form)
  await user.clear(f.getByLabelText('Machine'))
  await user.type(f.getByLabelText('Machine'), o.machine)
  await user.clear(f.getByLabelText('Line'))
  await user.type(f.getByLabelText('Line'), o.line)
  await user.selectOptions(f.getByLabelText('Category'), o.category)
  setDateTime('Start', o.start)
  setDateTime('End', o.end)
  if (o.reason) await user.type(f.getByLabelText('Reason / description'), o.reason)
  await user.click(f.getByRole('button', { name: 'Add event' }))
}

const eventRows = () => within(screen.getByRole('table', { name: 'Downtime events' })).getAllByRole('row').slice(1)

async function renderClean() {
  const user = userEvent.setup()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  const view = render(<DowntimePage />, { wrapper: MemoryRouter })
  await user.click(screen.getByRole('button', { name: 'Clear demo data' }))
  expect(screen.getByText(/No downtime events match/)).toBeInTheDocument()
  return { user, view }
}

afterEach(() => vi.restoreAllMocks())

describe('DowntimePage', () => {
  it('seeds demo data on first visit', () => {
    render(<DowntimePage />, { wrapper: MemoryRouter })
    expect(eventRows().length).toBe(15)
    expect(screen.getByRole('button', { name: 'Clear demo data' })).toBeInTheDocument()
  })

  it('adding an event shows it in the table and updates the Pareto top category', async () => {
    const { user } = await renderClean()
    await addEvent(user, { machine: 'Press 9', line: 'Line 3', category: 'Electrical', start: `${today}T00:10`, end: `${today}T00:40`, reason: 'Encoder cable' })

    const rows = eventRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Press 9')
    expect(rows[0]).toHaveTextContent('Encoder cable')
    expect(rows[0]).toHaveTextContent('30')
    expect(screen.getByRole('group', { name: 'Top loss' })).toHaveTextContent('Electrical')

    await user.click(screen.getByRole('tab', { name: 'Pareto & reliability' }))
    expect(screen.getByTestId('pareto-top')).toHaveTextContent('Top loss: Electrical — 30 min (100.0%)')

    await user.click(screen.getByRole('tab', { name: 'Event log' }))
    await addEvent(user, { machine: 'Press 9', line: 'Line 3', category: 'Mechanical', start: `${today}T01:00`, end: `${today}T02:00` })
    await user.click(screen.getByRole('tab', { name: 'Pareto & reliability' }))
    expect(screen.getByTestId('pareto-top')).toHaveTextContent('Top loss: Mechanical — 60 min (66.7%)')
    // reliability: 2 failures, 90 min unplanned → MTTR 45
    const rel = within(screen.getByRole('table', { name: 'Reliability metrics' }))
    expect(rel.getByRole('row', { name: /Press 9/ })).toHaveTextContent('45')
  })

  it('shows a validation error when end is before start and does not add the event', async () => {
    const { user } = await renderClean()
    await addEvent(user, { machine: 'CNC 1', line: 'Line 1', category: 'Quality', start: `${today}T09:00`, end: `${today}T08:30` })
    expect(screen.getByRole('alert')).toHaveTextContent('End must be after start')
    expect(screen.getByText(/No downtime events match/)).toBeInTheDocument()
  })

  it('validates duration > 0 in duration mode', async () => {
    const { user } = await renderClean()
    const form = within(screen.getByRole('form', { name: 'Log downtime event' }))
    await user.type(form.getByLabelText('Machine'), 'CNC 1')
    await user.type(form.getByLabelText('Line'), 'Line 1')
    setDateTime('Start', `${today}T09:00`)
    await user.selectOptions(form.getByLabelText('End by'), 'duration')
    await user.type(form.getByLabelText('Duration'), '0')
    await user.click(form.getByRole('button', { name: 'Add event' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Duration must be greater than 0 minutes')
    await user.clear(form.getByLabelText('Duration'))
    await user.type(form.getByLabelText('Duration'), '25')
    await user.click(form.getByRole('button', { name: 'Add event' }))
    expect(eventRows()).toHaveLength(1)
    expect(eventRows()[0]).toHaveTextContent('CNC 1')
  })

  it('deletes an event only after confirmation', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<DowntimePage />, { wrapper: MemoryRouter })
    const before = eventRows().length
    const firstMachineCell = within(eventRows()[0]).getAllByRole('cell')[2].textContent
    await user.click(within(eventRows()[0]).getByRole('button', { name: /^Delete/ }))
    expect(eventRows()).toHaveLength(before)

    confirm.mockReturnValue(true)
    await user.click(within(eventRows()[0]).getByRole('button', { name: /^Delete/ }))
    expect(eventRows()).toHaveLength(before - 1)
    expect(readStored<unknown[]>(EVENTS_KEY, [])).toHaveLength(before - 1)
    expect(firstMachineCell).toBeTruthy()
  })

  it('edits an event in place', async () => {
    const { user } = await renderClean()
    await addEvent(user, { machine: 'Press 9', line: 'Line 3', category: 'Electrical', start: `${today}T00:10`, end: `${today}T00:40` })
    await user.click(screen.getByRole('button', { name: /^Edit Press 9/ }))
    const form = within(screen.getByRole('form', { name: 'Edit downtime event' }))
    await user.selectOptions(form.getByLabelText('Category'), 'Quality')
    await user.click(form.getByRole('button', { name: 'Save changes' }))
    expect(eventRows()).toHaveLength(1)
    expect(eventRows()[0]).toHaveTextContent('Quality')
  })

  it('filters by category', async () => {
    const user = userEvent.setup()
    render(<DowntimePage />, { wrapper: MemoryRouter })
    await user.selectOptions(screen.getByLabelText('Filter category'), 'Material shortage')
    const rows = eventRows()
    expect(rows).toHaveLength(2)
    rows.forEach((r) => expect(r).toHaveTextContent('Material shortage'))
    expect(screen.getByRole('group', { name: 'Top loss' })).toHaveTextContent('Material shortage')
    expect(screen.getByRole('group', { name: 'Events' })).toHaveTextContent('2')
  })

  it('persists events across remount and does not re-seed demo data', async () => {
    const { user, view } = await renderClean()
    await addEvent(user, { machine: 'Lathe 2', line: 'Line 4', category: 'Other', start: `${today}T00:05`, end: `${today}T00:20` })
    view.unmount()
    render(<DowntimePage />, { wrapper: MemoryRouter })
    const rows = eventRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Lathe 2')
    expect(screen.queryByRole('button', { name: 'Clear demo data' })).not.toBeInTheDocument()
  })

  it('hides the Actions header with the shared sr-only class (no inline absolute positioning)', () => {
    render(<DowntimePage />, { wrapper: MemoryRouter })
    const label = within(screen.getByRole('table', { name: 'Downtime events' })).getByText('Actions')
    expect(label).toHaveClass('sr-only')
    expect(label.getAttribute('style')).toBeNull()
  })

  it('survives corrupt storage', () => {
    localStorage.setItem('mew:downtime.events', '{oops')
    localStorage.setItem('mew:downtime.oee', '"nope"')
    localStorage.setItem('mew:downtime.seeded', 'true')
    render(<DowntimePage />, { wrapper: MemoryRouter })
    expect(screen.getByText(/No downtime events match/)).toBeInTheDocument()
  })

  it('records a shift OEE entry and shows it in history', async () => {
    const { user } = await renderClean()
    await user.click(screen.getByRole('tab', { name: 'Shift OEE' }))
    expect(screen.getAllByText('No shifts recorded yet.')).toHaveLength(2)
    await user.type(screen.getByLabelText('OEE line'), 'Line 1')
    await user.type(screen.getByLabelText('Run time'), '420')
    await user.type(screen.getByLabelText('Ideal cycle time'), '30')
    await user.type(screen.getByLabelText('Total count'), '760')
    await user.type(screen.getByLabelText('Good count'), '800')
    expect(screen.getByRole('alert')).toHaveTextContent('Good count cannot exceed total count')
    await user.clear(screen.getByLabelText('Good count'))
    await user.type(screen.getByLabelText('Good count'), '722')
    expect(screen.getByRole('group', { name: 'OEE' })).toHaveTextContent('75.2%')
    await user.click(screen.getByRole('button', { name: 'Save shift' }))
    const hist = within(screen.getByRole('table', { name: 'OEE history' }))
    expect(hist.getAllByRole('row')).toHaveLength(2)
    expect(hist.getByText('75.2%')).toBeInTheDocument()
  })

  it('flags performance above 100% as a data error and clamps OEE', async () => {
    const { user } = await renderClean()
    await user.click(screen.getByRole('tab', { name: 'Shift OEE' }))
    await user.type(screen.getByLabelText('OEE line'), 'Line 1')
    await user.type(screen.getByLabelText('Run time'), '480')
    await user.type(screen.getByLabelText('Ideal cycle time'), '60')
    await user.type(screen.getByLabelText('Total count'), '600')
    await user.type(screen.getByLabelText('Good count'), '600')
    expect(screen.getByRole('alert')).toHaveTextContent(/Data error: performance is 125\.0%/)
    expect(screen.getByRole('group', { name: 'Performance' })).toHaveTextContent('100.0%')
    expect(screen.getByRole('group', { name: 'Performance' })).toHaveClass('tone-warn')
    expect(screen.getByRole('group', { name: 'OEE' })).toHaveTextContent('100.0%')
    expect(screen.getByRole('group', { name: 'OEE' })).not.toHaveClass('tone-good')
    await user.click(screen.getByRole('button', { name: 'Save shift' }))
    const hist = within(screen.getByRole('table', { name: 'OEE history' }))
    expect(hist.getByLabelText(/data error/i)).toBeInTheDocument()
  })

  it('derives OEE run time from logged unplanned downtime', async () => {
    const { user } = await renderClean()
    await addEvent(user, { machine: 'Press 9', line: 'Line 3', category: 'Electrical', start: `${today}T07:00`, end: `${today}T07:45` })
    await user.click(screen.getByRole('tab', { name: 'Shift OEE' }))
    await user.clear(screen.getByLabelText('OEE line'))
    await user.type(screen.getByLabelText('OEE line'), 'Line 3')
    await user.click(screen.getByRole('button', { name: 'Derive run time from log' }))
    expect(screen.getByLabelText('Run time')).toHaveValue(435)
  })
})
