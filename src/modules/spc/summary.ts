import type { DashboardTile } from '../../lib/dashboard'
import { readStored } from '../../lib/storage'
import { ACTIVE_KEY, DATASETS_KEY, SAMPLE_DATASETS, sanitizeDatasets } from './model'
import { analyze, cpkTone, fmtIndex } from './stats'

/** Dashboard tiles for the SPC module. Reads persisted state (sample data on first run) and never throws. */
export function summary(): DashboardTile[] {
  try {
    const datasets = sanitizeDatasets(readStored<unknown>(DATASETS_KEY, SAMPLE_DATASETS))
    const tiles: DashboardTile[] = [{ label: 'SPC datasets', value: String(datasets.length) }]
    if (datasets.length === 0) return tiles
    const activeId = readStored<unknown>(ACTIVE_KEY, null)
    const active = datasets.find((d) => d.id === activeId) ?? datasets[0]
    const a = analyze(active)
    const cpk = a.capability?.cpk ?? null
    tiles.push({ label: 'Latest Cpk', value: fmtIndex(cpk), tone: cpkTone(cpk), hint: active.name || active.characteristic || undefined })
    if (a.chart) {
      const ooc = a.oocIndices.length
      tiles.push({ label: 'Out-of-control points', value: String(ooc), tone: ooc > 0 ? 'bad' : 'good', hint: active.name || undefined })
    }
    return tiles
  } catch {
    return []
  }
}
