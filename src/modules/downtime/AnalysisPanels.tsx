import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Badge, Card, EmptyState, Field, Tabs } from '../../components/ui'
import { fmt, fmtPct } from '../../lib/format'
import type { DailyBucket, ParetoDimension, ParetoItem, ReliabilityRow } from './analysis'

const pctTick = (v: number) => `${Math.round(v * 100)}%`
const tooltipStyle = { background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }

export function ParetoPanel({ items, dimension, onDimension }: { items: ParetoItem[]; dimension: ParetoDimension; onDimension: (d: ParetoDimension) => void }) {
  const top = items[0]
  const vital = items.filter((i) => i.vital)
  return (
    <Card title="Pareto">
      <Tabs
        label="Pareto grouping"
        tabs={[
          { id: 'category', label: 'By category' },
          { id: 'machine', label: 'By machine' },
        ]}
        active={dimension}
        onChange={onDimension}
      />
      {!top ? (
        <EmptyState>No downtime in the selected range.</EmptyState>
      ) : (
        <div className="stack">
          <p style={{ margin: 0 }} data-testid="pareto-top">
            Top loss: <strong>{top.key}</strong> — {fmt(top.minutes, 0)} min ({fmtPct(top.pct)})
          </p>
          <p className="muted" style={{ margin: 0 }}>
            Vital few ({vital.length} of {items.length} reach 80%): {vital.map((v) => v.key).join(', ')}
          </p>
          <div className="chart-box">
            <ResponsiveContainer>
              <ComposedChart data={items} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="key" tick={{ fontSize: 11, fill: 'var(--muted)' }} interval={0} angle={-20} textAnchor="end" height={60} />
                <YAxis yAxisId="min" tick={{ fontSize: 11, fill: 'var(--muted)' }} label={{ value: 'min', angle: -90, position: 'insideLeft', fill: 'var(--muted)' }} />
                <YAxis yAxisId="pct" orientation="right" domain={[0, 1]} tickFormatter={pctTick} tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number, name: string) => (name === 'Cumulative %' ? fmtPct(v) : `${fmt(v, 0)} min`)} />
                {/* Bars are coloured per cell (vital few vs the rest), so the legend lists both colours explicitly. */}
                <Legend
                  payload={[
                    { value: 'Vital few (min)', type: 'square', id: 'vital', color: 'var(--chart-2)' },
                    { value: 'Other (min)', type: 'square', id: 'other', color: 'color-mix(in srgb, var(--chart-1) 45%, transparent)' },
                    { value: 'Cumulative %', type: 'line', id: 'cum', color: 'var(--chart-4)' },
                  ]}
                />
                <Bar yAxisId="min" dataKey="minutes" name="Downtime (min)" fill="var(--chart-1)" isAnimationActive={false}>
                  {items.map((i) => (
                    <Cell key={i.key} fill={i.vital ? 'var(--chart-2)' : 'var(--chart-1)'} fillOpacity={i.vital ? 1 : 0.45} />
                  ))}
                </Bar>
                <Line yAxisId="pct" type="monotone" dataKey="cumPct" name="Cumulative %" stroke="var(--chart-4)" strokeWidth={2} dot isAnimationActive={false} />
                <ReferenceLine yAxisId="pct" y={0.8} stroke="var(--bad)" strokeDasharray="4 4" label={{ value: '80%', fill: 'var(--bad)', fontSize: 11, position: 'insideTopRight' }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="table-wrap">
            <table aria-label="Pareto table">
              <thead>
                <tr>
                  <th>{dimension === 'category' ? 'Category' : 'Machine'}</th>
                  <th className="num">Minutes</th>
                  <th className="num">Share</th>
                  <th className="num">Cumulative</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.key}>
                    <td>{i.key}</td>
                    <td className="num">{fmt(i.minutes, 0)}</td>
                    <td className="num">{fmtPct(i.pct)}</td>
                    <td className="num">{fmtPct(i.cumPct)}</td>
                    <td>{i.vital && <Badge tone="bad">Vital few</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
  )
}

export function ReliabilityPanel({ rows, hoursPerDay, onHoursPerDay, days }: { rows: ReliabilityRow[]; hoursPerDay: number; onHoursPerDay: (h: number) => void; days: number }) {
  return (
    <Card title="Reliability by machine">
      <div className="form-grid" style={{ marginBottom: 12 }}>
        <Field
          label="Scheduled hours / day"
          type="number"
          min={0}
          max={24}
          step="any"
          suffix="h"
          value={Number.isFinite(hoursPerDay) ? hoursPerDay : ''}
          onChange={(e) => onHoursPerDay(e.target.value === '' ? NaN : Number(e.target.value))}
          hint={`Scheduled time = ${days} day${days === 1 ? '' : 's'} × ${fmt(hoursPerDay, 1)} h = ${fmt(days * hoursPerDay, 1)} h`}
        />
      </div>
      {rows.length === 0 ? (
        <EmptyState>No events in the selected range.</EmptyState>
      ) : (
        <div className="table-wrap">
          <table aria-label="Reliability metrics">
            <thead>
              <tr>
                <th>Machine</th>
                <th>Line</th>
                <th className="num">Failures</th>
                <th className="num">Unplanned min</th>
                <th className="num">Total min</th>
                <th className="num">MTTR (min)</th>
                <th className="num">MTBF (h)</th>
                <th className="num">Availability</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.machine}>
                  <td>{r.machine}</td>
                  <td>{r.line}</td>
                  <td className="num">{r.failures}</td>
                  <td className="num">{fmt(r.unplannedMin, 0)}</td>
                  <td className="num">{fmt(r.totalMin, 0)}</td>
                  <td className="num">{fmt(r.mttr, 1)}</td>
                  <td className="num">{fmt(r.mtbf === null ? null : r.mtbf / 60, 1)}</td>
                  <td className="num">{fmtPct(r.availability)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted" style={{ fontSize: '0.82rem' }}>
            Failures = unplanned stops. MTTR = unplanned downtime ÷ failures; MTBF = (scheduled time − unplanned downtime) ÷ failures; availability = MTBF ÷ (MTBF + MTTR). Planned events count toward total
            downtime only. Events crossing the range edge are clipped.
          </p>
        </div>
      )}
    </Card>
  )
}

export function TrendPanel({ buckets }: { buckets: DailyBucket[] }) {
  const total = buckets.reduce((s, b) => s + b.total, 0)
  return (
    <Card title="Daily downtime trend">
      {buckets.length === 0 ? (
        <EmptyState>Pick a valid date range.</EmptyState>
      ) : (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            {fmt(total, 0)} min over {buckets.length} day{buckets.length === 1 ? '' : 's'} · average {fmt(total / buckets.length, 0)} min/day. Events crossing midnight are split between days.
          </p>
          <div className="chart-box">
            <ResponsiveContainer>
              <BarChart data={buckets} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(5)} tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => `${fmt(v, 0)} min`} />
                <Legend />
                <Bar dataKey="unplanned" name="Unplanned" stackId="a" fill="var(--chart-2)" isAnimationActive={false} />
                <Bar dataKey="planned" name="Planned" stackId="a" fill="var(--chart-1)" isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Card>
  )
}
