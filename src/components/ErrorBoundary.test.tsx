import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

let shouldThrow = true
function Boom() {
  if (shouldThrow) throw new Error('kaboom')
  return <p>recovered</p>
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    shouldThrow = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => vi.restoreAllMocks())

  it('shows a recoverable error instead of crashing', async () => {
    render(<ErrorBoundary module="spc"><Boom /></ErrorBoundary>)
    expect(screen.getByRole('alert')).toHaveTextContent('kaboom')
    shouldThrow = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.getByText('recovered')).toBeInTheDocument()
  })

  it("resetting clears only that module's saved data", async () => {
    localStorage.setItem('mew:spc.datasets', '{bad')
    localStorage.setItem('mew:downtime.events', '[]')
    render(<ErrorBoundary module="spc"><Boom /></ErrorBoundary>)
    shouldThrow = false
    await userEvent.click(screen.getByRole('button', { name: /reset this page/i }))
    expect(localStorage.getItem('mew:spc.datasets')).toBeNull()
    expect(localStorage.getItem('mew:downtime.events')).toBe('[]')
    expect(screen.getByText('recovered')).toBeInTheDocument()
  })
})
