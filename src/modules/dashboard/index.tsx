import { Link } from 'react-router-dom'
import { PageHeader, Stat } from '../../components/ui'
import type { DashboardTile } from '../../lib/dashboard'
import { fmt } from '../../lib/format'
import { summary as calculatorsSummary } from '../calculators/summary'
import { summary as spcSummary } from '../spc/summary'
import { dailyTrend, lastNDays } from '../downtime/analysis'
import { buildSummary, storedOrSeed } from '../downtime/summary'
import { summary as qualitySummary } from '../quality/summary'
import { summary as changesSummary } from '../changes/summary'
import './dashboard.css'

const SECTIONS = [
  { path: '/spc', title: 'SPC & Capability', blurb: 'Check control limits, run rules and process capability.', summary: spcSummary },
  { path: '/quality', title: 'PFMEA & Root Cause', blurb: 'Rank failure modes and trace their causes with 5 Whys and fishbone diagrams.', summary: qualitySummary },
  { path: '/changes', title: 'Changes & Handover', blurb: 'Track engineering changes and pass open actions to the next shift.', summary: changesSummary },
  { path: '/calculators', title: 'Calculators', blurb: 'Calculate takt time, OEE and tolerance stacks. Balance a line or convert units.', summary: calculatorsSummary },
]

function SummaryStrip({ tiles }: { tiles: DashboardTile[] }) {
  if (!tiles.length) return null
  return (
    <div className="summary-strip">
      {tiles.map((t) => <Stat key={t.label} {...t} />)}
    </div>
  )
}

// Read the same snapshot for the bar heights, totals and demo indicator.
function readWeek() {
  try {
    const now = new Date()
    const { events, oee } = storedOrSeed(now)
    return {
      tiles: buildSummary(events, oee, now),
      days: dailyTrend(events, lastNDays(now, 7)),
      demo: events.some(e => e.demo) || oee.some(r => r.demo),
    }
  } catch {
    return null
  }
}

function DowntimeOverview() {
  const week = readWeek()
  const peak = Math.max(1, ...(week?.days.map(d => d.total) ?? []))
  return (
    <section className="week" aria-label="Downtime & OEE">
      <div className="week-intro">
        <div className="week-copy">
          <h2>Downtime &amp; OEE</h2>
          <p>Find the biggest losses and test how much line time a faster repair could recover.</p>
          <div className="row">
            <Link className="btn btn-primary" to="/downtime?view=recovery">Try the recovery planner</Link>
            <Link className="open-link" to="/downtime">Open →</Link>
          </div>
        </div>
        {week && (
          <figure className="week-plot" aria-label="Daily downtime in minutes">
            <figcaption>
              Daily downtime (min)
              {week.demo && <span>Includes demo data</span>}
            </figcaption>
            <div className="week-bars">
              {week.days.map(day => (
                <div key={day.date}>
                  <div className="week-column">
                    <span>{fmt(day.total, 0)}</span>
                    <i aria-hidden="true" style={{ height: (day.total / peak) * 73 + '%' }} />
                  </div>
                  <time dateTime={day.date}>{day.date.slice(5).replace('-', '/')}</time>
                </div>
              ))}
            </div>
          </figure>
        )}
      </div>
      {week && <SummaryStrip tiles={week.tiles} />}
    </section>
  )
}

export default function DashboardPage() {
  return (
    <div className="dashboard">
      <PageHeader title="Dashboard" subtitle="Your line at a glance. All data stays in this browser." />
      <DowntimeOverview />
      <div className="module-index">
        {SECTIONS.map(s => (
          <section key={s.path} aria-label={s.title}>
            <div className="module-label">
              <h2>{s.title}</h2>
              <Link className="open-link" to={s.path}>Open →</Link>
            </div>
            <p className="muted">{s.blurb}</p>
            <SummaryStrip tiles={s.summary()} />
          </section>
        ))}
      </div>
    </div>
  )
}
