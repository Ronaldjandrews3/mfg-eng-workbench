import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Badge, Button, Card, EmptyState, Field, Stat } from '../../components/ui'
import { downloadCsv } from '../../lib/csv'
import { fmt, fmtPct } from '../../lib/format'
import { readStored, uid, usePersistentState } from '../../lib/storage'
import { balanceLine, parseNum, taktTime } from './lib'
import { Formula, InputError, NumField } from './parts'
import { DEFAULT_BALANCE, DEFAULT_TAKT, KEYS, sanitizeBalance, taktInputFromState, withDefaults, type BalanceState, type TaskRow } from './state'

/** Takt computed from the Takt tab's saved inputs, if valid. */
function taktFromTaktTab(): number | null {
  const r = taktTime(taktInputFromState(withDefaults(readStored<unknown>(KEYS.takt, DEFAULT_TAKT), DEFAULT_TAKT)))
  return r.ok ? r.value.taktSec : null
}

export default function BalanceCalculator() {
  const [stored, setState, reset] = usePersistentState<BalanceState>(KEYS.balance, DEFAULT_BALANCE)
  const s = sanitizeBalance(stored)
  const update = (fn: (prev: BalanceState) => BalanceState) => setState((prev) => fn(sanitizeBalance(prev)))
  const setTask = (id: string, patch: Partial<TaskRow>) => update((p) => ({ ...p, tasks: p.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }))
  const addTask = () => update((p) => ({ ...p, tasks: [...p.tasks, { id: uid(), name: '', time: '' }] }))
  const removeTask = (id: string) => update((p) => ({ ...p, tasks: p.tasks.filter((t) => t.id !== id) }))
  const applyTaktTab = () => {
    const t = taktFromTaktTab()
    if (t !== null) update((p) => ({ ...p, takt: String(Math.round(t * 100) / 100) }))
  }

  const takt = parseNum(s.takt)
  const result = balanceLine(
    s.tasks.map((t) => ({ name: t.name, time: parseNum(t.time) })),
    takt,
  )
  const v = result.ok ? result.value : null
  const chartData = v?.stations.map((st) => ({ name: `S${st.index}`, load: st.load, overloaded: st.overloaded })) ?? []
  const taskName = (i: number) => s.tasks[i]?.name.trim() || `Task ${i + 1}`

  const exportCsv = () => {
    if (!v) return
    downloadCsv(
      'line-balance.csv',
      v.stations.flatMap((st) => st.tasks.map((t) => ({ station: st.index, task: t.name || `Task ${t.taskIndex + 1}`, time_s: t.time, station_load_s: st.load, takt_s: takt }))),
    )
  }

  return (
    <div className="stack">
      <div className="grid grid-2">
        <Card
          title="Tasks (in precedence order)"
          actions={
            <>
              <Button onClick={addTask}>Add task</Button>
              <Button variant="ghost" onClick={reset}>Reset</Button>
            </>
          }
        >
          <div className="form-grid" style={{ marginBottom: 12 }}>
            <NumField label="Line takt time" suffix="s" min={0} value={s.takt} onChange={(x) => update((p) => ({ ...p, takt: x }))} />
            <Button onClick={applyTaktTab}>Use takt from Takt tab</Button>
          </div>
          {s.tasks.length === 0 ? (
            <EmptyState>No tasks yet. Add the work elements in the order they must be done.</EmptyState>
          ) : (
            <div className="calc-rows">
              {s.tasks.map((t, i) => (
                <div key={t.id} className="calc-row task-row">
                  <Field label={`Task ${i + 1} name`} value={t.name} onChange={(e) => setTask(t.id, { name: e.target.value })} />
                  <NumField label={`Task ${i + 1} time`} suffix="s" min={0} value={t.time} onChange={(x) => setTask(t.id, { time: x })} />
                  <Button variant="danger" aria-label={`Remove task ${i + 1}`} onClick={() => removeTask(t.id)}>
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Balance results" actions={<Button onClick={exportCsv} disabled={!v}>Export CSV</Button>}>
          <div className="stack">
            {!result.ok && <InputError>{result.error}</InputError>}
            {v && v.overTaktTasks.length > 0 && (
              <div className="callout bad" role="alert">
                {v.overTaktTasks.map(taskName).join(', ')} {v.overTaktTasks.length === 1 ? 'is' : 'are'} longer than takt — split the task, add a parallel station or reduce its time.
              </div>
            )}
            <div className="grid grid-2">
              <Stat label="Stations" value={v ? String(v.stations.length) : '—'} hint="Sequential fill, never exceeding takt" />
              <Stat label="Theoretical minimum" value={v ? String(v.theoreticalMinStations) : '—'} hint="⌈Σ task time ÷ takt⌉" />
              <Stat label="Balance efficiency (vs. bottleneck)" value={fmtPct(v?.efficiency)} tone={v ? (v.efficiency >= 0.85 ? 'good' : v.efficiency >= 0.7 ? 'warn' : 'bad') : 'neutral'} hint="Σ task ÷ (stations × bottleneck station time)" />
              <Stat label="Balance delay" value={fmtPct(v?.balanceDelay)} hint="1 − efficiency vs. bottleneck" />
              <Stat label="Efficiency vs. takt" value={fmtPct(v?.efficiencyVsTakt)} tone={v ? (v.efficiencyVsTakt > 1 + 1e-9 ? 'bad' : 'neutral') : 'neutral'} hint="Σ task ÷ (stations × takt) — line utilisation at takt" />
            </div>
            <Formula>
              Total work {fmt(v?.totalWork, 1)} s · bottleneck {fmt(v?.maxStationTime, 1)} s · takt {fmt(Number.isFinite(takt) ? takt : null, 1)} s
            </Formula>
          </div>
        </Card>
      </div>

      {v && (
        <Card title="Station loads vs takt">
          <div className="chart-box" role="img" aria-label="Bar chart of station loads against the takt line">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 16, right: 16, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" stroke="var(--muted)" />
                <YAxis stroke="var(--muted)" unit=" s" domain={[0, (max: number) => Math.ceil((Math.max(max, takt) * 1.1) / 10) * 10]} allowDecimals={false} />
                <Tooltip formatter={(val: number) => [`${fmt(val, 1)} s`, 'Load']} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)' }} />
                <ReferenceLine y={takt} stroke="var(--chart-2)" strokeDasharray="6 3" label={{ value: `Takt ${fmt(takt, 1)} s`, position: 'insideTopRight', fill: 'var(--chart-2)' }} />
                <Bar dataKey="load" radius={[4, 4, 0, 0]}>
                  {chartData.map((d) => (
                    <Cell key={d.name} fill={d.overloaded ? 'var(--chart-2)' : 'var(--chart-1)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table>
              <thead>
                <tr>
                  <th>Station</th>
                  <th>Tasks</th>
                  <th className="num">Load (s)</th>
                  <th className="num">Idle (s)</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {v.stations.map((st) => (
                  <tr key={st.index}>
                    <td>S{st.index}</td>
                    <td>{st.tasks.map((t) => taskName(t.taskIndex)).join(', ')}</td>
                    <td className="num">{fmt(st.load, 1)}</td>
                    <td className="num">{fmt(st.idle, 1)}</td>
                    <td>{st.overloaded ? <Badge tone="bad">Over takt</Badge> : <Badge tone="good">OK</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
