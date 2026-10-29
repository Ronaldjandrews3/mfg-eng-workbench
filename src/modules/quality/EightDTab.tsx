import { useState, type FormEvent } from 'react'
import { Badge, Button, Card, EmptyState, Field, SelectField, TextAreaField } from '../../components/ui'
import { fmtPct } from '../../lib/format'
import { uid } from '../../lib/storage'
import {
  DISCIPLINES, DISCIPLINE_STATUSES, KEYS, closeEightD, completedDisciplines, eightDProgress, newEightD, reopenEightD,
  sanitizeEightDs, setDiscipline, todayIso, type DisciplineStatus, type EightD,
} from './logic'
import { useSanitizedList } from './useStore'

function Progress({ value, label }: { value: number; label: string }) {
  const pct = Math.round(value * 100)
  return (
    <div className="q-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <div className="q-progress-bar" style={{ width: `${pct}%` }} />
    </div>
  )
}

const STATUS_TONE: Record<DisciplineStatus, 'neutral' | 'info' | 'good'> = { 'Not started': 'neutral', 'In progress': 'info', Complete: 'good' }

export default function EightDTab() {
  const [list, update] = useSanitizedList(KEYS.eightD, sanitizeEightDs)
  const [title, setTitle] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const selected = list.find((r) => r.id === selectedId) ?? null

  const create = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    const r = newEightD(title, uid(), todayIso())
    update((prev) => [r, ...prev])
    setTitle('')
    setSelectedId(r.id)
    setErrors([])
  }
  const patch = (fn: (r: EightD) => EightD) => {
    if (!selected) return
    update((prev) => prev.map((r) => (r.id === selected.id ? fn(r) : r)))
  }
  const close = () => {
    if (!selected) return
    const res = closeEightD(selected, todayIso())
    setErrors(res.errors)
    if (res.ok) patch(() => res.value)
  }
  const remove = () => {
    if (!selected) return
    update((prev) => prev.filter((r) => r.id !== selected.id))
    setSelectedId(null)
  }

  return (
    <div className="stack">
      <Card title="New 8D report">
        <form onSubmit={create} className="row q-align-end" aria-label="New 8D report">
          <div className="q-grow">
            <Field label="Report title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Customer complaint #4471 – cracked brackets" />
          </div>
          <Button type="submit" variant="primary" disabled={!title.trim()}>
            Create report
          </Button>
        </form>
      </Card>

      <Card title="8D reports">
        {list.length === 0 ? (
          <EmptyState>No 8D reports yet.</EmptyState>
        ) : (
          <div className="table-wrap">
            <table aria-label="8D reports">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Opened</th>
                  <th>Target</th>
                  <th>Closed</th>
                  <th className="num">Progress</th>
                  <th>Status</th>
                  <th>
                    <span className="q-sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id} className={r.id === selectedId ? 'q-selected' : ''}>
                    <td>{r.title || 'Untitled'}</td>
                    <td>{r.opened || '—'}</td>
                    <td>{r.target || '—'}</td>
                    <td>{r.closed || '—'}</td>
                    <td className="num">{fmtPct(eightDProgress(r), 0)}</td>
                    <td>
                      <Badge tone={r.status === 'Closed' ? 'good' : 'info'}>{r.status}</Badge>
                    </td>
                    <td>
                      <Button variant="ghost" onClick={() => { setSelectedId(r.id); setErrors([]) }} aria-label={`Open ${r.title || 'report'}`}>
                        Open
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {selected && (
        <Card title={selected.title || 'Untitled 8D'} actions={<Badge tone={selected.status === 'Closed' ? 'good' : 'info'}>{selected.status}</Badge>}>
          <div className="stack">
            <div className="form-grid">
              <Field label="Title" value={selected.title} onChange={(e) => patch((r) => ({ ...r, title: e.target.value }))} />
              <Field label="Opened" type="date" value={selected.opened} onChange={(e) => patch((r) => ({ ...r, opened: e.target.value }))} />
              <Field label="Target close date" type="date" value={selected.target} onChange={(e) => patch((r) => ({ ...r, target: e.target.value }))} />
              <Field label="Closed" type="date" value={selected.closed} readOnly hint="Set when the report is closed" />
            </div>
            <div>
              <div className="row q-between">
                <strong>
                  Progress <span data-testid="eightd-progress">{fmtPct(eightDProgress(selected), 0)}</span>
                </strong>
                <span className="muted q-small">{completedDisciplines(selected)} of {DISCIPLINES.length} disciplines complete</span>
              </div>
              <Progress value={eightDProgress(selected)} label="8D progress" />
            </div>

            {DISCIPLINES.map((d) => {
              const disc = selected.disciplines[d.key]
              return (
                <fieldset key={d.key} className={`q-discipline ${disc.status === 'Complete' ? 'done' : ''}`}>
                  <legend>
                    {d.key} · {d.title} <Badge tone={STATUS_TONE[disc.status]}>{disc.status}</Badge>
                  </legend>
                  <p className="muted q-small q-m0">{d.hint}</p>
                  <div className="q-discipline-grid">
                    <TextAreaField label={`${d.key} ${d.title}`} value={disc.text} onChange={(e) => patch((r) => setDiscipline(r, d.key, { text: e.target.value }))} />
                    <SelectField label={`${d.key} status`} value={disc.status} options={DISCIPLINE_STATUSES} onChange={(e) => patch((r) => setDiscipline(r, d.key, { status: e.target.value as DisciplineStatus }))} />
                  </div>
                  {d.key === 'D2' && (
                    <div className="grid grid-2">
                      <TextAreaField label="IS (what, where, when, how much)" value={selected.is} onChange={(e) => patch((r) => ({ ...r, is: e.target.value }))} />
                      <TextAreaField label="IS NOT (could be, but is not)" value={selected.isNot} onChange={(e) => patch((r) => ({ ...r, isNot: e.target.value }))} />
                    </div>
                  )}
                </fieldset>
              )
            })}

            {errors.length > 0 && (
              <div className="callout bad" role="alert">
                <ul className="q-tight">
                  {errors.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="row">
              {selected.status === 'Open' ? (
                <Button variant="primary" onClick={close}>
                  Close report
                </Button>
              ) : (
                <Button onClick={() => patch(reopenEightD)}>Reopen report</Button>
              )}
              <Button variant="danger" onClick={remove}>
                Delete report
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}
