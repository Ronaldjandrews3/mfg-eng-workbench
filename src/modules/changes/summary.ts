import type { DashboardTile } from '../../lib/dashboard'
import { readStored } from '../../lib/storage'
import { KEYS, isEcnOpen, isOverdue, sanitizeActions, sanitizeEcns, sanitizeHandovers, seedEcns, sortHandovers } from './logic'

/** Pure core of the dashboard tiles, for deterministic tests. Inputs are raw (possibly corrupt) storage values. */
export function buildSummary(rawEcns: unknown, rawHandovers: unknown, rawActions: unknown, now: Date): DashboardTile[] {
  const ecns = sanitizeEcns(rawEcns)
  const actions = sanitizeActions(rawActions)
  const latest = sortHandovers(sanitizeHandovers(rawHandovers))[0]

  const open = ecns.filter(isEcnOpen)
  const awaiting = open.filter((e) => e.status === 'Submitted' || e.status === 'Under review').length
  const overdue = actions.filter((a) => isOverdue(a, now)).length
  const openActions = actions.filter((a) => a.status === 'Open').length

  return [
    { label: 'Open ECNs', value: String(open.length), tone: open.length > 0 ? 'info' : 'neutral', hint: `${awaiting} awaiting review` },
    { label: 'Overdue actions', value: String(overdue), tone: overdue > 0 ? 'bad' : 'good', hint: `${openActions} open in total` },
    latest
      ? {
          label: 'Last handover',
          value: latest.safetyFlag ? 'Safety issue' : 'No safety issues',
          tone: latest.safetyFlag ? 'bad' : 'good',
          hint: `${latest.line || '—'} · ${latest.date || '—'} shift ${latest.shift}`,
        }
      : { label: 'Last handover', value: 'None yet', tone: 'neutral' },
  ]
}

export function summary(): DashboardTile[] {
  try {
    const now = new Date()
    // Before the module is first opened, its ECN list is the seed data it will show.
    const rawEcns = readStored<unknown>(KEYS.ecns, undefined)
    return buildSummary(rawEcns === undefined ? seedEcns(now).ecns : rawEcns, readStored<unknown>(KEYS.handovers, []), readStored<unknown>(KEYS.actions, []), now)
  } catch {
    return []
  }
}
