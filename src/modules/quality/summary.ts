import type { DashboardTile } from '../../lib/dashboard'
import { readStored } from '../../lib/storage'
import { KEYS, isOverdue, rowAfterAp, sanitizeEightDs, sanitizePfmea, sanitizeWhys, todayIso } from './logic'

/** Dashboard tiles for PFMEA & Root Cause. Never throws, whatever is in storage. */
export function summary(): DashboardTile[] {
  try {
    const rows = sanitizePfmea(readStored<unknown>(KEYS.pfmea, null))
    const reports = sanitizeEightDs(readStored<unknown>(KEYS.eightD, null))
    const whys = sanitizeWhys(readStored<unknown>(KEYS.whys, null))
    const today = todayIso()

    const high = rows.filter((r) => rowAfterAp(r) === 'H').length
    const openActions = rows.filter((r) => r.action.trim() && r.status !== 'Done')
    const overdue = openActions.filter((r) => isOverdue(r, today)).length
    const open8d = reports.filter((r) => r.status === 'Open').length
    const openWhys = whys.filter((w) => w.status === 'Open').length

    return [
      { label: 'High AP failure modes', value: String(high), tone: high > 0 ? 'bad' : 'good', hint: `of ${rows.length} PFMEA rows (after actions)` },
      { label: 'Open PFMEA actions', value: String(openActions.length), tone: overdue > 0 ? 'warn' : 'neutral', hint: overdue > 0 ? `${overdue} overdue` : 'none overdue' },
      { label: 'Open 8D reports', value: String(open8d), tone: open8d > 0 ? 'info' : 'neutral', hint: `${openWhys} open 5 Whys` },
    ]
  } catch {
    return []
  }
}
