import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { cloneElement, type ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import CalculatorsPage from './index'

// jsdom has no layout, so give Recharts a fixed-size container and let it render real SVG.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>()
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactElement<{ width?: number; height?: number }> }) => (
      <div style={{ width: 600, height: 300 }}>{cloneElement(children, { width: 600, height: 300 })}</div>
    ),
  }
})

/** Text of a Stat's value (number + unit), e.g. "60s/unit". */
function statValue(label: string): string {
  return screen.getByRole('group', { name: label }).querySelector('.stat-value')?.textContent ?? ''
}

async function setField(user: ReturnType<typeof userEvent.setup>, label: string, value: string) {
  const input = screen.getByLabelText(label)
  await user.clear(input)
  if (value !== '') await user.type(input, value)
}

async function openTab(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('tab', { name }))
}

describe('CalculatorsPage', () => {
  it('opens on the takt tab with defaults computed', () => {
    render(<CalculatorsPage />)
    expect(screen.getByRole('tab', { name: 'Takt & line rate' })).toHaveAttribute('aria-selected', 'true')
    expect(statValue('Takt time')).toBe('60s/unit')
    expect(statValue('Required output')).toBe('60units/h')
    expect(statValue('Required stations')).toBe('3')
  })

  describe('Takt & line rate', () => {
    it('recomputes takt, rate and stations as the user types', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await setField(user, 'Shift length', '480')
      await setField(user, 'Breaks per shift', '0')
      await setField(user, 'Shifts per day', '1')
      await setField(user, 'Customer demand', '450')
      await setField(user, 'Total work content', '200')
      await setField(user, 'Stations available', '3')
      expect(statValue('Takt time')).toBe('64s/unit') // 28 800 s ÷ 450
      expect(statValue('Required output')).toBe('56.3units/h') // 56.25
      expect(statValue('Required stations')).toBe('4') // ⌈200 ÷ 64⌉
      expect(screen.getByRole('status')).toHaveTextContent(/cannot meet demand.*432 units\/day.*need 4/i) // floor(28800×3/200)
      await setField(user, 'Stations available', '4')
      expect(screen.getByRole('status')).toHaveTextContent(/can meet demand.*576 units\/day/i)
    })

    it('shows a validation message and dashes for zero demand', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await setField(user, 'Customer demand', '0')
      expect(screen.getByRole('alert')).toHaveTextContent(/demand must be greater than 0/i)
      expect(statValue('Takt time')).toBe('—s/unit')
      expect(statValue('Required stations')).toBe('—')
      expect(document.body.textContent).not.toMatch(/NaN|Infinity/)
    })

    it('rejects breaks as long as the shift', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await setField(user, 'Breaks per shift', '480')
      expect(screen.getByRole('alert')).toHaveTextContent(/shorter than the shift/i)
    })
  })

  describe('OEE', () => {
    it('computes A, P, Q and OEE from typed values', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'OEE')
      await setField(user, 'Planned production time', '480')
      await setField(user, 'Downtime', '60')
      await setField(user, 'Ideal cycle time', '2')
      await setField(user, 'Total count', '10000')
      await setField(user, 'Good count', '9000')
      expect(statValue('Availability')).toBe('87.5%') // 420 ÷ 480
      expect(statValue('Performance')).toBe('79.4%') // 2 × 10000 ÷ 25 200 s
      expect(statValue('Quality')).toBe('90.0%')
      expect(statValue('OEE')).toBe('62.5%') // 9000 × 2 ÷ 28 800 s
      expect(screen.getByRole('group', { name: 'OEE' })).toHaveClass('tone-warn')
      expect(screen.getByRole('group', { name: 'Quality' })).toHaveClass('tone-bad')
    })

    it('clamps performance above 100% and flags a data error', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'OEE')
      await setField(user, 'Ideal cycle time', '10')
      expect(screen.getByRole('alert')).toHaveTextContent(/data error/i)
      expect(statValue('Performance')).toBe('100.0%')
    })

    it('rejects good count above total count', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'OEE')
      await setField(user, 'Total count', '100')
      await setField(user, 'Good count', '101')
      expect(screen.getByRole('alert')).toHaveTextContent(/cannot exceed/i)
      expect(statValue('OEE')).toBe('—')
    })
  })

  describe('Tolerance stack-up', () => {
    it('shows worst-case and RSS limits for the default asymmetric stack', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'Tolerance stack-up')
      expect(statValue('Nominal gap')).toBe('0.5')
      expect(statValue('Worst-case min')).toBe('0.15')
      expect(statValue('Worst-case max')).toBe('0.75')
      expect(statValue('RSS mean')).toBe('0.45')
      expect(statValue('RSS min')).toBe('0.2768')
      expect(statValue('RSS max')).toBe('0.6232')
      expect(screen.getAllByText('PASS')).toHaveLength(2)
    })

    it('recomputes when a row is edited and reports spec failures', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'Tolerance stack-up')
      await setField(user, 'Dim 1 nominal', '50.3')
      expect(statValue('Nominal gap')).toBe('0.8')
      expect(statValue('Worst-case max')).toBe('1.05')
      expect(statValue('RSS max')).toBe('0.9232')
      expect(screen.getAllByText('FAIL')).toHaveLength(2) // USL 0.8
      await setField(user, 'Gap USL', '')
      await setField(user, 'Gap LSL', '')
      expect(screen.queryByText('FAIL')).not.toBeInTheDocument()
    })

    it('supports adding, editing direction and removing dimensions', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'Tolerance stack-up')
      await user.click(screen.getByRole('button', { name: 'Add dimension' }))
      await setField(user, 'Dim 4 nominal', '0.2')
      await setField(user, 'Dim 4 plus tol', '0.02')
      await setField(user, 'Dim 4 minus tol', '0.02')
      await user.selectOptions(screen.getByLabelText('Dim 4 direction'), '-1')
      expect(statValue('Nominal gap')).toBe('0.3')
      expect(statValue('Worst-case min')).toBe('-0.07')
      await user.click(screen.getByRole('button', { name: 'Remove dimension 4' }))
      expect(statValue('Nominal gap')).toBe('0.5')
      for (const n of [3, 2, 1]) await user.click(screen.getByRole('button', { name: `Remove dimension ${n}` }))
      expect(screen.getByRole('alert')).toHaveTextContent(/at least one dimension/i)
      expect(statValue('RSS max')).toBe('—')
    })

    it('rejects a negative tolerance', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'Tolerance stack-up')
      await setField(user, 'Dim 2 minus tol', '-0.1')
      expect(screen.getByRole('alert')).toHaveTextContent(/minus tolerance for Bearing width/i)
    })
  })

  describe('Line balancing', () => {
    it('balances the default tasks into stations', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'Line balancing')
      expect(statValue('Stations')).toBe('4')
      expect(statValue('Theoretical minimum')).toBe('3')
      expect(statValue('Balance efficiency (vs. bottleneck)')).toBe('75.0%')
      expect(statValue('Balance delay')).toBe('25.0%')
      const rows = within(screen.getByRole('table')).getAllByRole('row')
      expect(rows).toHaveLength(5)
      expect(rows[2]).toHaveTextContent(/S2.*Insert shaft, Torque cover.*60.*0/)
      const chart = screen.getByRole('img', { name: /station loads/i })
      expect(chart.querySelectorAll('.recharts-bar-rectangle')).toHaveLength(4)
      expect(chart).toHaveTextContent('Takt 60 s')
    })

    it('flags a task longer than takt and recomputes efficiency', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'Line balancing')
      await setField(user, 'Task 4 time', '70')
      expect(screen.getByRole('alert')).toHaveTextContent(/Torque cover is longer than takt/)
      expect(statValue('Stations')).toBe('5') // 55 | 20 | 70 | 15 | 50
      expect(statValue('Balance efficiency (vs. bottleneck)')).toBe('60.0%') // 210 ÷ (5 × 70)
      expect(screen.getByText('Over takt')).toBeInTheDocument()
    })

    it('validates takt and pulls takt from the Takt tab', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'Line balancing')
      await setField(user, 'Line takt time', '0')
      expect(screen.getByRole('alert')).toHaveTextContent(/takt time must be greater than 0/i)
      expect(statValue('Balance efficiency (vs. bottleneck)')).toBe('—')
      await user.click(screen.getByRole('button', { name: 'Use takt from Takt tab' }))
      expect(screen.getByLabelText('Line takt time')).toHaveValue(60)
      expect(statValue('Stations')).toBe('4')
    })

    it('labels efficiency vs. bottleneck and shows efficiency vs. takt', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'Line balancing')
      await setField(user, 'Line takt time', '120')
      // 115 | 65 → Σ 180; vs. bottleneck 180 ÷ (2 × 115); vs. takt 180 ÷ (2 × 120)
      expect(statValue('Balance efficiency (vs. bottleneck)')).toBe('78.3%')
      expect(statValue('Efficiency vs. takt')).toBe('75.0%')
    })

    it('handles an empty task list', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'Line balancing')
      for (const n of [6, 5, 4, 3, 2, 1]) await user.click(screen.getByRole('button', { name: `Remove task ${n}` }))
      expect(screen.getByRole('alert')).toHaveTextContent(/at least one task/i)
      await user.click(screen.getByRole('button', { name: 'Add task' }))
      await setField(user, 'Task 1 time', '45')
      expect(statValue('Stations')).toBe('1')
      expect(statValue('Balance efficiency (vs. bottleneck)')).toBe('100.0%')
    })
  })

  describe('Unit conversion', () => {
    it('converts length by default and temperature on request', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'Unit conversion')
      expect(screen.getByTestId('conv-mm')).toHaveTextContent('25.4')
      expect(screen.getByTestId('conv-thou')).toHaveTextContent('1,000')
      await user.selectOptions(screen.getByLabelText('Quantity'), 'temperature')
      await setField(user, 'Value', '100')
      expect(screen.getByLabelText('From unit')).toHaveValue('C')
      expect(screen.getByTestId('conv-F')).toHaveTextContent('212')
      expect(screen.getByTestId('conv-K')).toHaveTextContent('373.15')
    })

    it('converts torque and rejects temperatures below absolute zero', async () => {
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'Unit conversion')
      await user.selectOptions(screen.getByLabelText('Quantity'), 'torque')
      await setField(user, 'Value', '100')
      expect(screen.getByTestId('conv-lbf_ft')).toHaveTextContent('73.7562')
      await user.selectOptions(screen.getByLabelText('Quantity'), 'temperature')
      await setField(user, 'Value', '-300')
      expect(screen.getByRole('alert')).toHaveTextContent(/absolute zero/i)
      expect(screen.getByTestId('conv-K')).toHaveTextContent('—')
    })
  })

  it('persists the active tab and inputs across remounts', async () => {
    const user = userEvent.setup()
    const first = render(<CalculatorsPage />)
    await openTab(user, 'OEE')
    await setField(user, 'Good count', '18000')
    const oeeBefore = statValue('OEE')
    first.unmount()

    render(<CalculatorsPage />)
    expect(screen.getByRole('tab', { name: 'OEE' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('Good count')).toHaveValue(18000)
    expect(statValue('OEE')).toBe(oeeBefore)
    expect(statValue('OEE')).toBe('71.4%') // 18000 × 1 ÷ 25 200 s
  })

  it('persists table rows across remounts', async () => {
    const user = userEvent.setup()
    const first = render(<CalculatorsPage />)
    await openTab(user, 'Tolerance stack-up')
    await user.click(screen.getByRole('button', { name: 'Add dimension' }))
    await user.type(screen.getByLabelText('Dim 4 name'), 'Shim')
    first.unmount()

    render(<CalculatorsPage />)
    expect(screen.getByLabelText('Dim 4 name')).toHaveValue('Shim')
  })

  describe('corrupt saved state (regression)', () => {
    const seed = (key: string, value: unknown) => localStorage.setItem(`mew:calculators.${key}`, JSON.stringify(value))

    it('renders the stack-up tab with null / partial / non-array rows', async () => {
      for (const stored of [{ rows: [null], lsl: '', usl: '' }, { rows: [{ id: 'a', nominal: '1', plus: '0', minus: '0', direction: '1' }] }, { rows: { a: 1 } }, { rows: [{ id: 'x', name: 5, nominal: {}, plus: null }, 'junk'] }]) {
        localStorage.clear()
        seed('tab', 'stack')
        seed('stack', stored)
        const user = userEvent.setup()
        const view = render(<CalculatorsPage />)
        expect(screen.getByRole('tab', { name: 'Tolerance stack-up' })).toHaveAttribute('aria-selected', 'true')
        expect(screen.getByRole('heading', { name: 'Stack results' })).toBeInTheDocument()
        // The page stays usable: a dimension can still be added and edited.
        await user.click(screen.getByRole('button', { name: 'Add dimension' }))
        view.unmount()
      }
    })

    it('a row missing its name renders and computes', async () => {
      seed('stack', { rows: [{ id: 'a', nominal: '1', plus: '0.1', minus: '0.1', direction: '1' }] })
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'Tolerance stack-up')
      expect(screen.getByLabelText('Dim 1 name')).toHaveValue('')
      expect(statValue('Nominal gap')).toBe('1')
      await user.type(screen.getByLabelText('Dim 1 name'), 'Shim')
      expect(screen.getByLabelText('Dim 1 name')).toHaveValue('Shim')
    })

    it('renders the line-balancing tab with null / nameless tasks', async () => {
      for (const stored of [{ takt: '60', tasks: [{ id: 'a', time: '10' }] }, { takt: '60', tasks: [null] }, { takt: 7, tasks: 'x' }]) {
        localStorage.clear()
        seed('balance', stored)
        const user = userEvent.setup()
        const view = render(<CalculatorsPage />)
        await openTab(user, 'Line balancing')
        expect(screen.getByRole('heading', { name: 'Balance results' })).toBeInTheDocument()
        view.unmount()
      }
      localStorage.clear()
      seed('balance', { takt: '60', tasks: [{ id: 'a', time: '10' }] })
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      await openTab(user, 'Line balancing')
      expect(statValue('Stations')).toBe('1')
      expect(within(screen.getByRole('table')).getByText('Task 1')).toBeInTheDocument()
    })

    it('falls back to defaults for wrong-typed takt, OEE, units and tab', async () => {
      seed('tab', { bogus: true })
      seed('takt', { shiftMinutes: { x: 1 }, breakMinutes: null })
      seed('oee', ['not', 'an', 'object'])
      seed('units', { category: [], value: {}, from: false })
      const user = userEvent.setup()
      render(<CalculatorsPage />)
      expect(screen.getByRole('tab', { name: 'Takt & line rate' })).toHaveAttribute('aria-selected', 'true')
      expect(statValue('Takt time')).toBe('60s/unit')
      await openTab(user, 'OEE')
      expect(statValue('OEE')).not.toBe('—')
      await openTab(user, 'Unit conversion')
      expect(screen.getByTestId('conv-mm')).toHaveTextContent('25.4')
    })
  })
})
