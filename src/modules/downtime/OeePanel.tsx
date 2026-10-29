import { useMemo, useState, type FormEvent } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button, Card, EmptyState, Field, SelectField, Stat, type Tone } from '../../components/ui'
import { fmt, fmtPct } from '../../lib/format'
import { computeOee, deriveRunTime, SHIFTS, sortOee, type DowntimeEvent, type OeeInput, type OeeRecord } from './analysis'

interface Props {
  records: OeeRecord[]
  events: DowntimeEvent[]
  lines: string[]
  today: string
  onAdd: (r: Omit<OeeRecord, 'id'>) => void
  onDelete: (r: OeeRecord) => void
}

const toNum = (s: string) => (s.trim() === '' ? NaN : Number(s))
const tone = (v: number | null, good: number, warn: number): Tone => (v === null ? 'neutral' : v >= good ? 'good' : v >= warn ? 'warn' : 'bad')
/** A data error (performance > 100 %) is never shown as 'good'. */
const flagged = (t: Tone, dataError: boolean): Tone => (dataError && t === 'good' ? 'warn' : t)

export function OeePanel({ records, events, lines, today, onAdd, onDelete }: Props) {
  const [form, setForm] = useState({ date: today, line: lines[0] ?? '', shift: '1st', planned: '480', run: '', cycle: '', total: '', good: '' })
  const [note, setNote] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const input: OeeInput = { plannedMin: toNum(form.planned), runMin: toNum(form.run), idealCycleSec: toNum(form.cycle), totalCount: toNum(form.total), goodCount: toNum(form.good) }
  const result = computeOee(input)
  const complete = Object.values(input).every(Number.isFinite)

  const derive = () => {
    const d = deriveRunTime(events, form.line.trim(), form.date, form.shift, toNum(form.planned))
    if (!d) {
      setNote('Enter a date, shift and planned time first.')
      return
    }
    set('run', String(Math.round(d.runMin * 100) / 100))
    setNote(`Derived: ${fmt(toNum(form.planned), 0)} planned − ${fmt(d.downtimeMin, 0)} min unplanned downtime logged on ${form.line || '(no line)'} during the ${form.shift} shift.`)
  }

  const save = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (!complete || result.errors.length > 0 || !form.date || !form.line.trim()) return
    onAdd({ ...input, date: form.date, line: form.line.trim(), shift: form.shift })
    setForm((f) => ({ ...f, run: '', total: '', good: '' }))
    setNote(null)
    setSubmitted(false)
  }

  const chronological = useMemo(() => sortOee(records), [records])
  const chartData = chronological.map((r) => ({ label: `${r.date.slice(5)} ${r.shift}${chronological.some((o) => o.line !== r.line) ? ` ${r.line}` : ''}`, oee: computeOee(r).oee }))
  const blocking = [...(complete ? [] : submitted ? ['Fill in all numeric fields'] : []), ...(complete || submitted ? result.errors : []), ...(submitted && !form.line.trim() ? ['Line is required'] : [])]

  return (
    <div className="stack">
      <Card title="Shift OEE entry">
        <form onSubmit={save} noValidate aria-label="Shift OEE entry" className="stack" style={{ gap: 12 }}>
          <div className="form-grid dt-form-grid">
            <Field label="Shift date" type="date" value={form.date} onChange={(e) => set('date', e.target.value)} />
            <Field label="OEE line" value={form.line} onChange={(e) => set('line', e.target.value)} list="dt-line-list-oee" />
            <SelectField label="Shift" value={form.shift} onChange={(e) => set('shift', e.target.value)} options={SHIFTS.map((s) => ({ value: s.id, label: s.label }))} />
            <Field label="Planned time" type="number" min={0} suffix="min" value={form.planned} onChange={(e) => set('planned', e.target.value)} hint="Shift length minus planned stops" />
            <Field label="Run time" type="number" min={0} suffix="min" value={form.run} onChange={(e) => set('run', e.target.value)} />
            <div className="field">
              <span className="dt-label-spacer" aria-hidden="true">
                Derive
              </span>
              <Button onClick={derive}>Derive run time from log</Button>
            </div>
            <Field label="Ideal cycle time" type="number" min={0} step="any" suffix="s/part" value={form.cycle} onChange={(e) => set('cycle', e.target.value)} />
            <Field label="Total count" type="number" min={0} value={form.total} onChange={(e) => set('total', e.target.value)} />
            <Field label="Good count" type="number" min={0} value={form.good} onChange={(e) => set('good', e.target.value)} />
          </div>
          <datalist id="dt-line-list-oee">
            {lines.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
          {note && <div className="callout">{note}</div>}
          <div className="grid grid-4">
            <Stat label="Availability" value={fmtPct(result.availability)} tone={tone(result.availability, 0.9, 0.75)} />
            <Stat
              label="Performance"
              value={fmtPct(result.performance)}
              tone={result.performanceDataError ? 'warn' : tone(result.performance, 0.95, 0.8)}
              hint={result.performanceDataError ? `Data error: raw ${fmtPct(result.performanceRaw)}, clamped to 100%` : undefined}
            />
            <Stat label="Quality" value={fmtPct(result.quality)} tone={tone(result.quality, 0.99, 0.95)} />
            <Stat label="OEE" value={fmtPct(result.oee)} tone={flagged(tone(result.oee, 0.85, 0.6), result.performanceDataError)} hint="World class ≥ 85%" />
          </div>
          {blocking.length > 0 && (
            <div className="callout bad" role="alert">
              {blocking.map((m) => (
                <div key={m}>{m}</div>
              ))}
            </div>
          )}
          {result.warnings.map((w) => (
            <div key={w} className="callout warn" role="alert">
              {w}
            </div>
          ))}
          <div className="row">
            <Button type="submit" variant="primary">
              Save shift
            </Button>
          </div>
        </form>
      </Card>

      <Card title="OEE trend">
        {chartData.length === 0 ? (
          <EmptyState>No shifts recorded yet.</EmptyState>
        ) : (
          <div className="chart-box">
            <ResponsiveContainer>
              <LineChart data={chartData} margin={{ top: 12, right: 24, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                <YAxis domain={[0, 1]} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }} formatter={(v: number) => fmtPct(v)} />
                {/* The 85% line is named in the legend, so no in-plot label can be clipped or cover the last point. */}
                <Legend
                  payload={[
                    { value: 'OEE', type: 'line', id: 'oee', color: 'var(--chart-1)' },
                    { value: 'World class 85%', type: 'plainline', id: 'wc', color: 'var(--good)', payload: { strokeDasharray: '4 4' } },
                  ]}
                />
                <ReferenceLine y={0.85} stroke="var(--good)" strokeDasharray="4 4" />
                <Line type="monotone" dataKey="oee" name="OEE" stroke="var(--chart-1)" strokeWidth={2} dot isAnimationActive={false} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card title="OEE history">
        {chronological.length === 0 ? (
          <EmptyState>No shifts recorded yet.</EmptyState>
        ) : (
          <div className="table-wrap">
            <table aria-label="OEE history" className="dt-oee-history">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Line</th>
                  <th>Shift</th>
                  <th className="num">Planned</th>
                  <th className="num">Run</th>
                  <th className="num">Good / total</th>
                  <th className="num">A</th>
                  <th className="num">P</th>
                  <th className="num">Q</th>
                  <th className="num">OEE</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {[...chronological].reverse().map((r) => {
                  const o = computeOee(r)
                  return (
                    <tr key={r.id}>
                      <td>{r.date}</td>
                      <td>{r.line}</td>
                      <td>{r.shift}</td>
                      <td className="num">{fmt(r.plannedMin, 0)}</td>
                      <td className="num">{fmt(r.runMin, 0)}</td>
                      <td className="num">
                        {fmt(r.goodCount, 0)} / {fmt(r.totalCount, 0)}
                      </td>
                      <td className="num">{fmtPct(o.availability)}</td>
                      <td className="num" title={o.performanceDataError ? `Data error: raw performance ${fmtPct(o.performanceRaw)}` : undefined}>
                        {fmtPct(o.performance)}
                        {o.performanceDataError && <span aria-label="data error: performance above 100%"> ⚠</span>}
                      </td>
                      <td className="num">{fmtPct(o.quality)}</td>
                      <td className="num">
                        <strong>{fmtPct(o.oee)}</strong>
                      </td>
                      <td className="dt-row-actions">
                        <Button
                          variant="ghost"
                          aria-label={`Delete OEE record ${r.date} ${r.shift} ${r.line}`}
                          onClick={() => {
                            if (window.confirm(`Delete OEE record for ${r.line}, ${r.date} ${r.shift} shift?`)) onDelete(r)
                          }}
                        >
                          Delete
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
