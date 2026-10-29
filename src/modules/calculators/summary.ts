import type { DashboardTile } from '../../lib/dashboard'
import { fmt, fmtPct } from '../../lib/format'
import { readStored } from '../../lib/storage'
import { oee, oeeTone, taktTime } from './lib'
import { DEFAULT_OEE, DEFAULT_TAKT, KEYS, oeeInputFromState, taktInputFromState, withDefaults } from './state'

const isRecord = (v: unknown): v is object => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Tiles from the user's last saved calculator inputs. Only uses data the user actually saved; never throws. */
export function summary(): DashboardTile[] {
  const tiles: DashboardTile[] = []
  try {
    const takt = readStored<unknown>(KEYS.takt, null)
    if (isRecord(takt)) {
      const r = taktTime(taktInputFromState(withDefaults(takt, DEFAULT_TAKT)))
      if (r.ok) {
        const line = r.value.line
        tiles.push({
          label: 'Takt time',
          value: `${fmt(r.value.taktSec, 1)} s`,
          tone: line?.canMeetDemand === false ? 'bad' : 'info',
          hint: line ? `${line.requiredStations} station(s) needed` : `${fmt(r.value.requiredPerHour, 1)} units/h`,
        })
      }
    }
  } catch {
    // ignore malformed storage
  }
  try {
    const saved = readStored<unknown>(KEYS.oee, null)
    if (isRecord(saved)) {
      const r = oee(oeeInputFromState(withDefaults(saved, DEFAULT_OEE)))
      if (r.ok) tiles.push({ label: 'Last OEE calc', value: fmtPct(r.value.oee), tone: oeeTone('oee', r.value.oee), hint: 'World class ≥ 85%' })
    }
  } catch {
    // ignore malformed storage
  }
  return tiles
}
