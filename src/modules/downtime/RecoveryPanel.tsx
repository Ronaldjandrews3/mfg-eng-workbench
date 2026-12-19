import { useState, type ReactNode } from 'react'
import { Badge, Button, Card, EmptyState, SelectField } from '../../components/ui'
import { fmt, fmtPct } from '../../lib/format'
import { durationMinutes, eventMinutes, formatDateTime, NO_FILTERS, type DateRange, type DowntimeEvent, type EventFilters, type ParetoDimension } from './analysis'
import { modelRecovery } from './recovery'

interface Props {
  events: DowntimeEvent[]
  range: DateRange | null
  filters: EventFilters
}

// A fixed local morning on a fictitious line. Never added to the event log.
const sample = [
  { id: 'press', machine: 'Press', category: 'Mechanical', start: '08:00', end: '09:00', reason: 'Feeder jam' },
  { id: 'welder', machine: 'Welder', category: 'Electrical', start: '08:45', end: '09:15', reason: 'Drive alarm' },
] as const
const morning = (time: string) => new Date(`2026-01-20T${time}:00`)
const example = {
  range: { start: morning('08:00'), end: morning('09:15') },
  filters: NO_FILTERS,
  events: sample.map((stop) => ({
    ...stop, line: 'Demo line', planned: false, reportedBy: '', demo: true,
    start: morning(stop.start).toISOString(), end: morning(stop.end).toISOString(),
  })),
} satisfies Props

function ExampleTimeline({ changes }: { changes: { event: DowntimeEvent, after: number }[] }) {
  const start = example.range.start.toISOString()
  const duration = durationMinutes(start, example.range.end.toISOString())
  const width = (minutes: number) => `${100 * minutes / duration}%`

  return (
    <div className="dt-lines dt-timeline">
      <h3>Machine stops on the same timeline</h3>
      {example.events.map((event, i) => {
        const logged = eventMinutes(event)
        const modeled = changes.find((change) => change.event === event)?.after ?? logged
        return (
          <div key={event.id}>
            <div className="dt-range-label">
              <span><strong>{event.machine}</strong> {sample[i].start}–{sample[i].end}</span>
              <span>{fmt(modeled)} of {logged} min</span>
            </div>
            <div className="dt-track" aria-hidden="true">
              <span style={{ marginLeft: width(durationMinutes(start, event.start)), width: width(modeled) }} />
              <span className="dt-trim" style={{ width: width(logged - modeled) }} />
            </div>
          </div>
        )
      })}
      <p className="muted">Solid bars show modeled stops. Outlines show the time trimmed. Both machines must be up for the line to run.</p>
    </div>
  )
}

export function RecoveryPanel({ children, ...log }: Props & { children: ReactNode }) {
  const [demo, setDemo] = useState(false)
  return (
    <>
      <div className="dt-source">
        {demo ? <strong>Sample line · 08:00 to 09:15</strong> : children}
        <Button variant={demo ? 'secondary' : 'primary'} onClick={() => setDemo(!demo)}>{demo ? 'Return to logged stops' : 'Try overlapping stops'}</Button>
      </div>
      <Scenario key={demo ? 'sample' : 'log'} {...(demo ? example : log)} demo={demo} />
    </>
  )
}

function Scenario({ events, range, filters, demo }: Props & { demo: boolean }) {
  const [dimension, setDimension] = useState<ParetoDimension>('category')
  const [target, setTarget] = useState('')
  const [pct, setPct] = useState(50)
  const model = range && modelRecovery(events, range, filters, dimension, target, pct)

  if (!model) {
    return (
      <Card title="Line downtime recovery">
        <EmptyState>{range ? 'No unplanned stops match these filters. Change the filters or log an unplanned stop.' : 'Choose a valid date range.'}</EmptyState>
      </Card>
    )
  }

  const { options, selected, changes, rows, before, after, recovered, shortened, overlap } = model
  const max = rows[0].before
  const reset = () => {
    setDimension('category')
    setTarget('')
    setPct(50)
  }

  return (
    <Card title="Line downtime recovery" className="dt-recovery" actions={<>
      <Badge tone="info">Simulation</Badge>
      <Button variant="ghost" onClick={reset}>Reset scenario</Button>
    </>}>
      <div className="dt-scenario">
        <div className="dt-controls stack">
          <SelectField
            label="Group unplanned stops by"
            value={dimension}
            options={[{ value: 'category', label: 'Category' }, { value: 'machine', label: 'Machine' }]}
            onChange={(e) => {
              setDimension(e.target.value === 'machine' ? 'machine' : 'category')
              setTarget('')
            }}
          />
          <SelectField
            label="Improvement target"
            value={selected.key}
            options={options.map((item) => ({ value: item.key, label: `${item.key} · ${fmt(item.minutes)} min` }))}
            onChange={(e) => setTarget(e.target.value)}
          />
          <div className="field">
            <div className="dt-range-label">
              <label htmlFor="dt-cut">Shorten each stop by</label>
              <strong>{pct}%</strong>
            </div>
            <input type="range" id="dt-cut" min={0} max={100} step={1} value={pct} aria-valuetext={`${pct}%`} onChange={(e) => setPct(e.currentTarget.valueAsNumber)} />
            <div className="dt-range-label muted" aria-hidden="true"><span>No change</span><span>Eliminate stop</span></div>
          </div>
          <p className="muted">Each stop starts at the same time and ends earlier. The event log and shift records stay unchanged.</p>
        </div>

        <div className="dt-preview stack">
          <div role="status" aria-atomic="true">
            <div className="dt-result">
              <strong>{fmt(recovered)} min</strong> recovered
              <Badge tone={recovered > 0 ? 'good' : 'neutral'}>{fmtPct(recovered / before)} reduction</Badge>
            </div>
            <p><b>{fmt(before)} min</b> recorded and <b>{fmt(after)} min</b> modeled across {rows.length === 1 ? 'one line' : `${rows.length} lines`}.</p>
          </div>
          <div className="dt-lines">
            <div className="dt-legend">
              <span>Line</span>
              <span className="dt-key">Remaining</span>
              <span className="dt-key dt-key-gain">Recovered</span>
            </div>
            {rows.map((row) => (
              <div key={row.line} className="dt-line" role="group" aria-label={row.line}>
                <div className="dt-line-label">
                  <strong>{row.line}</strong>
                  <span>{fmt(row.after)} of {fmt(row.before)} min</span>
                  <b>{fmt(row.recovered)} min</b>
                </div>
                <div className="dt-track" aria-hidden="true">
                  <span style={{ width: `${100 * row.after / max}%` }} />
                  <span className="dt-gain" style={{ width: `${100 * row.recovered / max}%` }} />
                </div>
              </div>
            ))}
          </div>
          <p className="callout">
            {changes.length} {changes.length === 1 ? 'stop' : 'stops'} · {fmt(shortened)} min trimmed in range.{' '}
            {overlap > 0.005
              ? `${fmt(overlap)} min overlap other stops on the same line, so only ${fmt(recovered)} min count toward recovery.`
              : 'No overlapping time to deduct.'}
          </p>
          {demo ? (
            <ExampleTimeline changes={changes} />
          ) : (
            <p className="muted">Filters select which stops to shorten. Totals include all stops on the selected lines, including planned work. Concurrent stops count once per line.</p>
          )}
        </div>
      </div>
      <details>
        <summary>Inspect {selected.key} stops ({changes.length})</summary>
        <div className="table-wrap">
          <table aria-label="Modeled stops">
            <thead>
              <tr><th>Start</th><th>Line</th><th>Machine</th><th>Reason</th><th className="num">Logged min</th><th className="num">Modeled min</th></tr>
            </thead>
            <tbody>
              {changes.map(({ event, before, after }, i) => (
                <tr key={i}>
                  <td>{formatDateTime(event.start)}</td><td>{event.line}</td><td>{event.machine}</td><td>{event.reason || event.category}</td>
                  <td className="num">{fmt(before)}</td><td className="num">{fmt(after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">Minutes show the portion of each stop inside the date range, before merging overlaps.</p>
      </details>
    </Card>
  )
}
