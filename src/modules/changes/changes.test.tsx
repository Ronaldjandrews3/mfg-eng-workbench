import { render, screen, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { STORAGE_PREFIX } from '../../lib/storage'
import ChangesPage from './index'
import { localDateKey } from './logic'
import { buildSummary, summary } from './summary'

const year = new Date().getFullYear()
const ecnNo = (n: number) => `ECN-${year}-${String(n).padStart(3, '0')}`

function setup() {
  const user = userEvent.setup()
  const utils = render(<ChangesPage />)
  return { user, ...utils }
}

async function createEcn(user: UserEvent, title: string) {
  await user.click(screen.getByRole('button', { name: 'New ECN' }))
  await user.type(screen.getByLabelText('Title'), title)
  await user.click(screen.getByRole('button', { name: 'Create ECN' }))
}

const workflowButtons = () => within(screen.getByRole('region', { name: 'Workflow' })).queryAllByRole('button').map((b) => b.textContent)

describe('Change notices', () => {
  it('seeds three example ECNs on first load', () => {
    setup()
    for (const n of [1, 2, 3]) expect(screen.getByRole('button', { name: ecnNo(n) })).toBeInTheDocument()
  })

  it('creates an ECN and shows its auto-generated number', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'New ECN' }))
    await user.click(screen.getByRole('button', { name: 'Create ECN' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Title is required')

    await user.type(screen.getByLabelText('Title'), 'Swap M6 fastener to M8')
    await user.type(screen.getByLabelText('Part number(s)'), 'P-100, P-101')
    await user.type(screen.getByLabelText('Revision from'), 'B')
    await user.type(screen.getByLabelText('Revision to'), 'C')
    await user.selectOptions(screen.getByLabelText('Priority'), 'High')
    await user.selectOptions(screen.getByLabelText('Reason'), 'Safety')
    await user.click(screen.getByLabelText('Drawing'))
    await user.click(screen.getByLabelText('Use up existing stock'))
    await user.click(screen.getByRole('button', { name: 'Create ECN' }))

    expect(screen.getByRole('status')).toHaveTextContent(`Created ${ecnNo(4)}`)
    expect(screen.getByTestId('ecn-number')).toHaveTextContent(ecnNo(4))
    const details = screen.getByRole('region', { name: `${ecnNo(4)} — Swap M6 fastener to M8` })
    expect(details).toHaveTextContent('P-100, P-101')
    expect(details).toHaveTextContent('Use up existing stock')
    expect(details).toHaveTextContent('Drawing')

    await user.click(screen.getByRole('button', { name: /All change notices/ }))
    expect(screen.getByRole('button', { name: ecnNo(4) })).toBeInTheDocument()
  })

  it('advances through the workflow, offering only legal transitions', async () => {
    const { user } = setup()
    await createEcn(user, 'Workflow test')
    expect(workflowButtons()).toEqual(['Submit'])

    await user.click(screen.getByRole('button', { name: 'Submit' }))
    expect(workflowButtons()).toEqual(['Start review'])

    await user.click(screen.getByRole('button', { name: 'Start review' }))
    expect(workflowButtons()).toEqual(['Approve', 'Reject'])

    await user.type(screen.getByLabelText('Comment (required to reject)'), 'Looks good')
    await user.click(screen.getByRole('button', { name: 'Approve' }))
    expect(workflowButtons()).toEqual(['Mark implemented'])
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Mark implemented' }))
    expect(workflowButtons()).toEqual(['Close'])
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(workflowButtons()).toEqual([])
    expect(screen.getByRole('region', { name: 'Workflow' })).toHaveTextContent('no further transitions')

    const history = screen.getByRole('region', { name: 'History' })
    expect(within(history).getAllByRole('row')).toHaveLength(1 + 6) // header + created + 5 transitions
    expect(history).toHaveTextContent('Under review → Approved')
    expect(history).toHaveTextContent('Looks good')
  })

  it('requires a comment to reject', async () => {
    const { user } = setup()
    await createEcn(user, 'Reject me')
    await user.click(screen.getByRole('button', { name: 'Submit' }))
    await user.click(screen.getByRole('button', { name: 'Start review' }))

    await user.click(screen.getByRole('button', { name: 'Reject' }))
    expect(screen.getByRole('alert')).toHaveTextContent('A comment is required to reject')
    expect(workflowButtons()).toEqual(['Approve', 'Reject']) // still under review

    await user.type(screen.getByLabelText('Comment (required to reject)'), 'No business case')
    await user.click(screen.getByRole('button', { name: 'Reject' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(workflowButtons()).toEqual(['Close'])
    expect(screen.getByRole('region', { name: 'History' })).toHaveTextContent('No business case')
  })

  it('filters by search text and status', async () => {
    const { user } = setup()
    await user.type(screen.getByLabelText('Search'), 'HSG-7731')
    expect(screen.getByRole('button', { name: ecnNo(3) })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: ecnNo(1) })).not.toBeInTheDocument()
    await user.clear(screen.getByLabelText('Search'))
    await user.selectOptions(screen.getByLabelText('Status filter'), 'Approved')
    expect(screen.getAllByRole('button', { name: /^ECN-/ }).map((b) => b.textContent)).toEqual([ecnNo(2)])
  })

  it('never reuses a deleted number', async () => {
    const { user } = setup()
    await createEcn(user, 'Short lived')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }))
    expect(screen.queryByRole('button', { name: ecnNo(4) })).not.toBeInTheDocument()
    await createEcn(user, 'Next one')
    expect(screen.getByTestId('ecn-number')).toHaveTextContent(ecnNo(5))
  })

  it('edits an ECN', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: ecnNo(3) }))
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const title = screen.getByLabelText('Title')
    await user.clear(title)
    await user.type(title, 'Renamed change')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(screen.getByRole('region', { name: `${ecnNo(3)} — Renamed change` })).toBeInTheDocument()
  })
})

describe('Shift handover', () => {
  async function fillHandover(user: UserEvent, line: string, issues: string[]) {
    await user.click(screen.getByRole('button', { name: 'New handover' }))
    const lineInput = screen.getByLabelText('Line / area')
    await user.clear(lineInput)
    await user.type(lineInput, line)
    await user.type(screen.getByLabelText('Author'), 'Dana')
    if (issues.length) await user.type(screen.getByLabelText('Open issues (one per line)'), issues.join('{Enter}'))
  }

  it('creates a handover and "start from previous" carries over open issues from the same line', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('tab', { name: 'Shift Handover' }))

    await fillHandover(user, 'Line 1', ['Coolant leak on M3', 'Guard sensor intermittent'])
    await user.click(screen.getByLabelText('Safety issue this shift'))
    await user.type(screen.getByLabelText('Safety notes'), 'Oil on floor near M3')
    await user.type(screen.getByLabelText('Produced'), '90')
    await user.type(screen.getByLabelText('Target'), '100')
    expect(screen.getByLabelText('Attainment')).toHaveTextContent('90.0%')
    await user.click(screen.getByRole('button', { name: 'Add machine' }))
    await user.type(screen.getByLabelText('Machine 1'), 'M3')
    await user.selectOptions(screen.getByLabelText('Machine 1 status'), 'Degraded')
    await user.click(screen.getByRole('button', { name: 'Save handover' }))

    const report = screen.getByRole('article', { name: 'Handover report' })
    expect(report).toHaveTextContent('Safety issue reported')
    expect(report).toHaveTextContent('90.0%')
    expect(within(report).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Coolant leak on M3', 'Guard sensor intermittent'])
    await user.click(screen.getByRole('button', { name: /All handovers/ }))

    // A different line, whose issues must NOT be carried into Line 1.
    await fillHandover(user, 'Line 2', ['Line 2 conveyor noise'])
    await user.click(screen.getByRole('button', { name: 'Save handover' }))
    await user.click(screen.getByRole('button', { name: /All handovers/ }))

    await user.click(screen.getByRole('button', { name: 'New handover' }))
    expect(screen.getByRole('button', { name: 'Start from previous' })).toBeDisabled()
    await user.type(screen.getByLabelText('Line / area'), 'Line 1')
    await user.click(screen.getByRole('button', { name: 'Start from previous' }))
    expect(screen.getByText(/Carried over 2 open issues/)).toHaveClass('callout')
    expect(screen.getByLabelText('Open issues (one per line)')).toHaveValue('Coolant leak on M3\nGuard sensor intermittent')
    expect(screen.getByLabelText('Machine 1')).toHaveValue('M3')
    expect(screen.getByLabelText('Machine 1 status')).toHaveValue('Degraded')
  })

  it('reports when there is no previous handover, and shows — for a zero target', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('tab', { name: 'Shift Handover' }))
    await user.click(screen.getByRole('button', { name: 'New handover' }))
    await user.type(screen.getByLabelText('Line / area'), 'Line 7')
    await user.click(screen.getByRole('button', { name: 'Start from previous' }))
    expect(screen.getByText(/No previous handover found for “Line 7”/)).toHaveClass('callout')
    await user.type(screen.getByLabelText('Produced'), '50')
    await user.type(screen.getByLabelText('Target'), '0')
    expect(screen.getByLabelText('Attainment')).toHaveTextContent('—')
  })

  it('lists newest first, filters by line and prints', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    localStorage.setItem(
      STORAGE_PREFIX + 'changes.handovers',
      JSON.stringify([
        { id: 'a', date: '2026-01-01', shift: 'A', line: 'Line 1', openIssues: [], equipment: [], createdAt: '' },
        { id: 'b', date: '2026-01-02', shift: 'B', line: 'Line 2', openIssues: [], equipment: [], createdAt: '' },
        { id: 'c', date: '2026-01-02', shift: 'C', line: 'Line 1', openIssues: [], equipment: [], createdAt: '' },
      ]),
    )
    const { user } = setup()
    await user.click(screen.getByRole('tab', { name: 'Shift Handover' }))
    const views = () => screen.getAllByRole('button', { name: /^View handover/ }).map((b) => b.getAttribute('aria-label'))
    expect(views()).toEqual(['View handover Line 1 2026-01-02 shift C', 'View handover Line 2 2026-01-02 shift B', 'View handover Line 1 2026-01-01 shift A'])
    await user.selectOptions(screen.getByLabelText('Line filter'), 'Line 2')
    expect(views()).toEqual(['View handover Line 2 2026-01-02 shift B'])
    await user.click(screen.getByRole('button', { name: /^View handover/ }))
    await user.click(screen.getByRole('button', { name: 'Print' }))
    expect(print).toHaveBeenCalledOnce()
    print.mockRestore()
  })
})

describe('Action items', () => {
  const dayOffset = (days: number) => {
    const d = new Date()
    d.setDate(d.getDate() + days)
    return localDateKey(d)
  }

  async function addAction(user: UserEvent, title: string, due: string) {
    await user.type(screen.getByLabelText('Action title'), title)
    if (due) await user.type(screen.getByLabelText('Due date'), due)
    await user.click(screen.getByRole('button', { name: 'Add action' }))
  }

  it('flags overdue items and marks them done', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('tab', { name: 'Action Items' }))
    await addAction(user, 'Update PFMEA', dayOffset(-1))
    await addAction(user, 'Call supplier', dayOffset(0))

    const rows = screen.getAllByTestId('action-row')
    expect(rows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual(['Update PFMEA', 'Call supplier']) // sorted by due
    expect(within(rows[0]).getByText('Overdue')).toBeInTheDocument()
    expect(within(rows[1]).queryByText('Overdue')).not.toBeInTheDocument()
    expect(within(rows[1]).getByText('Due today')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Overdue' })).toHaveTextContent('1')

    await user.click(screen.getByRole('button', { name: 'Mark done: Update PFMEA' }))
    expect(screen.queryByText('Overdue', { selector: '.badge' })).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Overdue' })).toHaveTextContent('0')
    expect(screen.getByRole('button', { name: 'Reopen: Update PFMEA' })).toBeInTheDocument()
  })

  it('links an action to an ECN and jumps to it', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('tab', { name: 'Action Items' }))
    await user.type(screen.getByLabelText('Action title'), 'Update drawing')
    await user.selectOptions(screen.getByLabelText('Linked ECN'), ecnNo(2))
    expect(screen.getByLabelText('Source')).toHaveValue('ECN')
    await user.click(screen.getByRole('button', { name: 'Add action' }))
    await user.click(screen.getByRole('button', { name: ecnNo(2) }))
    expect(screen.getByTestId('ecn-number')).toHaveTextContent(ecnNo(2))
    expect(screen.getByRole('region', { name: 'Linked action items' })).toHaveTextContent('Update drawing')
  })
})

describe('persistence & robustness', () => {
  it('keeps ECNs, handovers and actions across a remount', async () => {
    const first = setup()
    await createEcn(first.user, 'Persist me')
    await first.user.click(screen.getByRole('tab', { name: 'Action Items' }))
    await first.user.type(screen.getByLabelText('Action title'), 'Persisted action')
    await first.user.click(screen.getByRole('button', { name: 'Add action' }))
    first.unmount()

    const { user } = setup()
    expect(screen.getByRole('button', { name: ecnNo(4) })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^ECN-/ })).toHaveLength(4) // seeds not duplicated
    await user.click(screen.getByRole('tab', { name: 'Action Items' }))
    expect(screen.getByText('Persisted action')).toBeInTheDocument()
  })

  it('does not reseed after all ECNs are deleted', async () => {
    localStorage.setItem(STORAGE_PREFIX + 'changes.ecns', '[]')
    setup()
    expect(screen.getByText(/No change notices yet/)).toBeInTheDocument()
  })

  it('survives corrupt storage', () => {
    localStorage.setItem(STORAGE_PREFIX + 'changes.ecns', '{"oops":true}')
    localStorage.setItem(STORAGE_PREFIX + 'changes.handovers', '{not json')
    localStorage.setItem(STORAGE_PREFIX + 'changes.actions', '42')
    setup()
    expect(screen.getByRole('heading', { name: 'Changes & Handover' })).toBeInTheDocument()
    expect(() => summary()).not.toThrow()
    expect(summary().find((t) => t.label === 'Open ECNs')?.value).toBe('0')
  })
})

describe('dashboard summary', () => {
  const now = new Date(2026, 9, 29, 10)

  it('reports open ECNs, overdue actions and the latest handover safety flag', () => {
    const tiles = buildSummary(
      [
        { id: '1', number: 'ECN-2026-001', status: 'Under review' },
        { id: '2', number: 'ECN-2026-002', status: 'Closed' },
        { id: '3', number: 'ECN-2026-003', status: 'Draft' },
      ],
      [
        { id: 'h1', date: '2026-10-28', shift: 'C', line: 'Line 1', safetyFlag: true },
        { id: 'h2', date: '2026-10-29', shift: 'A', line: 'Line 2', safetyFlag: false },
      ],
      [
        { id: 'a', due: '2026-10-28', status: 'Open' },
        { id: 'b', due: '2026-10-29', status: 'Open' },
        { id: 'c', due: '2026-10-01', status: 'Done' },
      ],
      now,
    )
    expect(tiles).toEqual([
      { label: 'Open ECNs', value: '2', tone: 'info', hint: '1 awaiting review' },
      { label: 'Overdue actions', value: '1', tone: 'bad', hint: '2 open in total' },
      { label: 'Last handover', value: 'No safety issues', tone: 'good', hint: 'Line 2 · 2026-10-29 shift A' },
    ])
  })

  it('handles empty storage (seeds count as the first-load ECNs)', () => {
    const tiles = summary()
    expect(tiles.find((t) => t.label === 'Open ECNs')?.value).toBe('3')
    expect(tiles.find((t) => t.label === 'Overdue actions')).toMatchObject({ value: '0', tone: 'good' })
    expect(tiles.find((t) => t.label === 'Last handover')?.value).toBe('None yet')
  })

  it('flags a safety issue on the latest handover', () => {
    const tiles = buildSummary([], [{ id: 'h', date: '2026-10-29', shift: 'B', line: 'L', safetyFlag: true }], [], now)
    expect(tiles[2]).toMatchObject({ value: 'Safety issue', tone: 'bad' })
  })
})
