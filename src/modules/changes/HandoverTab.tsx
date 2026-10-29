import { useState, type FormEvent } from 'react'
import { Badge, Button, Card, EmptyState, Field, SelectField, TextAreaField, type Tone } from '../../components/ui'
import { fmt, fmtPct } from '../../lib/format'
import { uid } from '../../lib/storage'
import {
  EQUIPMENT_STATUSES,
  SHIFTS,
  attainment,
  carryOverEquipment,
  carryOverIssues,
  latestHandoverForLine,
  linesOf,
  localDateKey,
  normalizeLine,
  parseCount,
  parseLines,
  sortHandovers,
  type EquipmentState,
  type EquipmentStatus,
  type Handover,
  type Shift,
} from './logic'
import type { ChangesStore } from './useChangesStore'

type View = { kind: 'list' } | { kind: 'new' } | { kind: 'view'; id: string }

const EQUIP_TONE: Record<EquipmentStatus, Tone> = { Running: 'good', Degraded: 'warn', Down: 'bad' }
const shiftLabel = (s: Shift) => SHIFTS.find((x) => x.value === s)?.label ?? s

function attainmentTone(a: number | null): Tone {
  if (a === null) return 'neutral'
  return a >= 0.95 ? 'good' : a >= 0.85 ? 'warn' : 'bad'
}

export function HandoverTab({ store }: { store: ChangesStore }) {
  const { handovers, setHandovers } = store
  const [view, setView] = useState<View>({ kind: 'list' })

  if (view.kind === 'new') {
    return (
      <HandoverForm
        handovers={handovers}
        onCancel={() => setView({ kind: 'list' })}
        onSave={(h) => {
          setHandovers([...handovers, h])
          setView({ kind: 'view', id: h.id })
        }}
      />
    )
  }
  if (view.kind === 'view') {
    const h = handovers.find((x) => x.id === view.id)
    if (!h) return <EmptyState>Handover not found.</EmptyState>
    return (
      <HandoverView
        h={h}
        onBack={() => setView({ kind: 'list' })}
        onDelete={() => {
          setHandovers(handovers.filter((x) => x.id !== h.id))
          setView({ kind: 'list' })
        }}
      />
    )
  }
  return <HandoverList handovers={handovers} onNew={() => setView({ kind: 'new' })} onOpen={(id) => setView({ kind: 'view', id })} />
}

function HandoverList({ handovers, onNew, onOpen }: { handovers: Handover[]; onNew: () => void; onOpen: (id: string) => void }) {
  const [line, setLine] = useState('All')
  const lines = linesOf(handovers)
  const rows = sortHandovers(line === 'All' ? handovers : handovers.filter((h) => normalizeLine(h.line) === normalizeLine(line)))

  return (
    <Card
      title="Shift handovers"
      actions={
        <Button variant="primary" onClick={onNew}>
          New handover
        </Button>
      }
    >
      {handovers.length > 0 && (
        <div style={{ maxWidth: 240, marginBottom: 12 }}>
          <SelectField label="Line filter" options={[{ value: 'All', label: 'All lines' }, ...lines.map((l) => ({ value: l, label: l }))]} value={line} onChange={(e) => setLine(e.target.value)} />
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState>No handovers logged yet. Use “New handover” at the end of the shift.</EmptyState>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Shift</th>
                <th>Line</th>
                <th>Author</th>
                <th>Safety</th>
                <th className="num">Attainment</th>
                <th>Equipment</th>
                <th className="num">Open issues</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((h) => {
                const a = attainment(h.produced, h.target)
                const down = h.equipment.filter((e) => e.status === 'Down').length
                const degraded = h.equipment.filter((e) => e.status === 'Degraded').length
                return (
                  <tr key={h.id}>
                    <td>{h.date || '—'}</td>
                    <td>{shiftLabel(h.shift)}</td>
                    <td>{h.line || '—'}</td>
                    <td>{h.author || '—'}</td>
                    <td>{h.safetyFlag ? <Badge tone="bad">Safety issue</Badge> : <Badge tone="good">OK</Badge>}</td>
                    <td className="num">
                      <Badge tone={attainmentTone(a)}>{fmtPct(a)}</Badge>
                    </td>
                    <td>
                      {down > 0 && <Badge tone="bad">{down} down</Badge>} {degraded > 0 && <Badge tone="warn">{degraded} degraded</Badge>}
                      {down === 0 && degraded === 0 && <span className="muted">{h.equipment.length ? 'All running' : '—'}</span>}
                    </td>
                    <td className="num">{h.openIssues.length}</td>
                    <td>
                      <Button variant="ghost" onClick={() => onOpen(h.id)} aria-label={`View handover ${h.line} ${h.date} shift ${h.shift}`}>
                        View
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
  )
}

type EquipRow = EquipmentState & { key: string }

function HandoverForm({ handovers, onSave, onCancel }: { handovers: Handover[]; onSave: (h: Handover) => void; onCancel: () => void }) {
  const lines = linesOf(handovers)
  const [date, setDate] = useState(() => localDateKey(new Date()))
  const [shift, setShift] = useState<Shift>('A')
  const [line, setLine] = useState(lines.length === 1 ? lines[0] : '')
  const [author, setAuthor] = useState('')
  const [safetyFlag, setSafetyFlag] = useState(false)
  const [safetyNotes, setSafetyNotes] = useState('')
  const [qualityIssues, setQualityIssues] = useState('')
  const [produced, setProduced] = useState('')
  const [target, setTarget] = useState('')
  const [equipment, setEquipment] = useState<EquipRow[]>([])
  const [openIssues, setOpenIssues] = useState('')
  const [nextShiftNotes, setNextShiftNotes] = useState('')
  const [message, setMessage] = useState<{ tone: 'good' | 'warn' | 'bad'; text: string } | null>(null)

  const a = attainment(parseCount(produced), parseCount(target))

  function startFromPrevious() {
    const prev = latestHandoverForLine(handovers, line)
    if (!prev) {
      setMessage({ tone: 'warn', text: `No previous handover found for “${line.trim() || '(no line)'}”.` })
      return
    }
    const issues = carryOverIssues(handovers, line)
    // Merge with anything already typed, without duplicates.
    const merged = [...new Set([...parseLines(openIssues), ...issues])]
    setOpenIssues(merged.join('\n'))
    if (equipment.length === 0) setEquipment(carryOverEquipment(handovers, line).map((e) => ({ ...e, key: uid() })))
    setMessage({ tone: 'good', text: `Carried over ${issues.length} open issue${issues.length === 1 ? '' : 's'} from ${prev.date} shift ${prev.shift}.` })
  }

  function updateEquip(key: string, patch: Partial<EquipmentState>) {
    setEquipment((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!line.trim()) return setMessage({ tone: 'bad', text: 'Line / area is required.' })
    if (!date) return setMessage({ tone: 'bad', text: 'Date is required.' })
    onSave({
      id: uid(),
      date,
      shift,
      line: line.trim(),
      author: author.trim(),
      safetyFlag,
      safetyNotes: safetyNotes.trim(),
      qualityIssues: qualityIssues.trim(),
      produced: parseCount(produced),
      target: parseCount(target),
      equipment: equipment.filter((r) => r.machine.trim()).map(({ machine, status, note }) => ({ machine: machine.trim(), status, note: note.trim() })),
      openIssues: parseLines(openIssues),
      nextShiftNotes: nextShiftNotes.trim(),
      createdAt: new Date().toISOString(),
    })
  }

  return (
    <Card title="New shift handover">
      <form className="stack" onSubmit={submit} noValidate>
        {message && (
          <div className={`callout ${message.tone}`} role={message.tone === 'bad' ? 'alert' : 'status'}>
            {message.text}
          </div>
        )}
        <div className="form-grid">
          <Field label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <SelectField label="Shift" options={SHIFTS} value={shift} onChange={(e) => setShift(e.target.value as Shift)} />
          <Field label="Line / area" list="changes-lines" value={line} onChange={(e) => setLine(e.target.value)} />
          <Field label="Author" value={author} onChange={(e) => setAuthor(e.target.value)} />
        </div>
        <datalist id="changes-lines">
          {lines.map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
        <div className="row">
          <Button onClick={startFromPrevious} disabled={!line.trim()}>
            Start from previous
          </Button>
          <span className="muted">Pulls open issues and machine states from this line’s most recent handover.</span>
        </div>

        <fieldset className="changes-fieldset">
          <legend>Safety</legend>
          <label className="row">
            <input type="checkbox" style={{ width: 'auto' }} checked={safetyFlag} onChange={(e) => setSafetyFlag(e.target.checked)} /> Safety issue this shift
          </label>
          {safetyFlag && <TextAreaField label="Safety notes" value={safetyNotes} onChange={(e) => setSafetyNotes(e.target.value)} />}
        </fieldset>
        <TextAreaField label="Quality issues" value={qualityIssues} onChange={(e) => setQualityIssues(e.target.value)} />

        <div className="form-grid">
          <Field label="Produced" type="number" min={0} inputMode="numeric" value={produced} onChange={(e) => setProduced(e.target.value)} suffix="pcs" />
          <Field label="Target" type="number" min={0} inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value)} suffix="pcs" />
          <div className="field">
            <span className="changes-label">Attainment</span>
            <output aria-label="Attainment" className={`changes-attain tone-${attainmentTone(a)}`}>
              {fmtPct(a)}
            </output>
          </div>
        </div>

        <fieldset className="changes-fieldset">
          <legend>Equipment status</legend>
          <div className="stack" style={{ gap: 8 }}>
            {equipment.length === 0 && <p className="muted" style={{ margin: 0 }}>No machines listed.</p>}
            {equipment.map((r, i) => (
              <div className="changes-equip-row" key={r.key}>
                <Field label={`Machine ${i + 1}`} value={r.machine} onChange={(e) => updateEquip(r.key, { machine: e.target.value })} />
                <SelectField label={`Machine ${i + 1} status`} options={EQUIPMENT_STATUSES} value={r.status} onChange={(e) => updateEquip(r.key, { status: e.target.value as EquipmentStatus })} />
                <Field label={`Machine ${i + 1} note`} value={r.note} onChange={(e) => updateEquip(r.key, { note: e.target.value })} />
                <Button variant="ghost" aria-label={`Remove machine ${i + 1}`} onClick={() => setEquipment((rows) => rows.filter((x) => x.key !== r.key))}>
                  Remove
                </Button>
              </div>
            ))}
            <div>
              <Button onClick={() => setEquipment((rows) => [...rows, { key: uid(), machine: '', status: 'Running', note: '' }])}>Add machine</Button>
            </div>
          </div>
        </fieldset>

        <TextAreaField label="Open issues (one per line)" value={openIssues} onChange={(e) => setOpenIssues(e.target.value)} />
        <TextAreaField label="Notes for next shift" value={nextShiftNotes} onChange={(e) => setNextShiftNotes(e.target.value)} />
        <div className="row">
          <Button type="submit" variant="primary">
            Save handover
          </Button>
          <Button onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </Card>
  )
}

function HandoverView({ h, onBack, onDelete }: { h: Handover; onBack: () => void; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const a = attainment(h.produced, h.target)
  return (
    <div className="stack">
      <div className="row changes-no-print">
        <Button variant="ghost" onClick={onBack}>
          ← All handovers
        </Button>
        <Button variant="primary" onClick={() => window.print()}>
          Print
        </Button>
        {confirm ? (
          <>
            <Button variant="danger" onClick={onDelete}>
              Confirm delete
            </Button>
            <Button onClick={() => setConfirm(false)}>Keep</Button>
          </>
        ) : (
          <Button variant="danger" onClick={() => setConfirm(true)}>
            Delete
          </Button>
        )}
      </div>
      <article className="card changes-print-root" aria-label="Handover report">
        <header className="changes-print-head">
          <h2>
            Shift handover — {h.line} · {h.date} · Shift {shiftLabel(h.shift)}
          </h2>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Author: {h.author || '—'}
          </p>
        </header>
        <div className={`callout ${h.safetyFlag ? 'bad' : 'good'}`} style={{ margin: '12px 0' }}>
          <strong>{h.safetyFlag ? 'Safety issue reported' : 'No safety issues reported'}</strong>
          {h.safetyFlag && h.safetyNotes && <div className="changes-pre">{h.safetyNotes}</div>}
        </div>
        <dl className="changes-dl">
          <dt>Production</dt>
          <dd>
            {fmt(h.produced, 0)} / {fmt(h.target, 0)} pcs — attainment <strong>{fmtPct(a)}</strong>
          </dd>
          <dt>Quality issues</dt>
          <dd className="changes-pre">{h.qualityIssues || 'None'}</dd>
        </dl>
        <h3 className="changes-section">Equipment status</h3>
        {h.equipment.length === 0 ? (
          <p className="muted">No machines listed.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Machine</th>
                <th>Status</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {h.equipment.map((e, i) => (
                <tr key={i}>
                  <td>{e.machine}</td>
                  <td>
                    <Badge tone={EQUIP_TONE[e.status]}>{e.status}</Badge>
                  </td>
                  <td>{e.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <h3 className="changes-section">Open issues carried over</h3>
        {h.openIssues.length === 0 ? (
          <p className="muted">None.</p>
        ) : (
          <ul className="changes-list" aria-label="Open issues">
            {h.openIssues.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        )}
        <h3 className="changes-section">Notes for next shift</h3>
        <p className="changes-pre">{h.nextShiftNotes || '—'}</p>
      </article>
    </div>
  )
}
