import { Link } from 'react-router-dom'
import { Card, PageHeader, Stat } from '../../components/ui'
import type { DashboardTile } from '../../lib/dashboard'
import { summary as calculatorsSummary } from '../calculators/summary'
import { summary as spcSummary } from '../spc/summary'
import { summary as downtimeSummary } from '../downtime/summary'
import { summary as qualitySummary } from '../quality/summary'
import { summary as changesSummary } from '../changes/summary'

const SECTIONS: { path: string; title: string; blurb: string; summary: () => DashboardTile[] }[] = [
  { path: '/downtime', title: 'Downtime & OEE', blurb: 'Log stoppages, see the Pareto of losses, track MTBF / MTTR and OEE.', summary: downtimeSummary },
  { path: '/spc', title: 'SPC & Capability', blurb: 'Control charts with run-rule detection and Cp / Cpk / Pp / Ppk.', summary: spcSummary },
  { path: '/quality', title: 'PFMEA & Root Cause', blurb: 'Risk-rank failure modes and work problems with 5 Whys and fishbone.', summary: qualitySummary },
  { path: '/changes', title: 'Changes & Handover', blurb: 'Track engineering change notices and shift handover notes.', summary: changesSummary },
  { path: '/calculators', title: 'Calculators', blurb: 'Takt, OEE, tolerance stack-up, line balancing and unit conversion.', summary: calculatorsSummary },
]

function safeSummary(fn: () => DashboardTile[]): DashboardTile[] {
  try {
    return fn()
  } catch {
    return []
  }
}

export default function DashboardPage() {
  return (
    <div className="stack">
      <PageHeader title="Dashboard" subtitle="Today's picture across your line. All data stays in this browser." />
      <div className="grid grid-2">
        {SECTIONS.map((s) => {
          const tiles = safeSummary(s.summary)
          return (
            <Card key={s.path} title={s.title} actions={<Link to={s.path}>Open →</Link>}>
              <p className="muted" style={{ marginTop: 0 }}>
                {s.blurb}
                {s.path === '/downtime' && <> <Link to="/downtime?view=recovery">Try the recovery planner</Link></>}
              </p>
              {tiles.length > 0 && (
                <div className="grid grid-3">
                  {tiles.map((t) => (
                    <Stat key={t.label} label={t.label} value={t.value} tone={t.tone} hint={t.hint} />
                  ))}
                </div>
              )}
            </Card>
          )
        })}
      </div>
    </div>
  )
}
