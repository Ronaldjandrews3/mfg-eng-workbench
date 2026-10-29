import { useMemo, useState, type FormEvent } from 'react'
import { Badge, Button, Card, EmptyState, Field, SelectField, Stat, TextAreaField } from '../../components/ui'
import { downloadCsv } from '../../lib/csv'
import { uid } from '../../lib/storage'
import {
  ACTION_STATUSES, AP_LABEL, AP_TONE, KEYS, PFMEA_CSV_COLUMNS, SORT_OPTIONS, apCounts, emptyDraft, filterRows, isOverdue,
  isReRated, pfmeaCsvRows, previewDraft, rowAfterAp, rowAfterRpn, rowAp, rowRpn, rowToDraft, sanitizePfmea, sortRows,
  todayIso, validateDraft, type ActionPriority, type ActionStatus, type DraftErrors, type PfmeaDraft, type PfmeaRow,
  type SortDir, type SortKey,
} from './logic'
import { useSanitizedList } from './useStore'

function ApBadge({ ap }: { ap: ActionPriority }) {
  return (
    <span title={`Action Priority ${AP_LABEL[ap]}`}>
      <Badge tone={AP_TONE[ap]}>{ap}</Badge>
    </span>
  )
}

type Editing = { mode: 'new' } | { mode: 'edit'; id: string } | null

export default function PfmeaTab() {
  const [rows, update] = useSanitizedList(KEYS.pfmea, sanitizePfmea)
  const [editing, setEditing] = useState<Editing>(null)
  const [draft, setDraft] = useState<PfmeaDraft>(emptyDraft)
  const [submitted, setSubmitted] = useState(false)
  const [apFilter, setApFilter] = useState<ActionPriority | 'All'>('All')
  const [statusFilter, setStatusFilter] = useState<ActionStatus | 'All'>('All')
  const [sortKey, setSortKey] = useState<SortKey>('ap')
  const [sortDir, setSortDir] = useState<SortDir>('desc')

  const counts = useMemo(() => apCounts(rows), [rows])
  const visible = useMemo(() => sortRows(filterRows(rows, { ap: apFilter, status: statusFilter }), sortKey, sortDir), [rows, apFilter, statusFilter, sortKey, sortDir])
  const validation = useMemo(() => validateDraft(draft), [draft])
  const preview = previewDraft(draft)
  const errors: DraftErrors = submitted ? validation.errors : {}
  const today = todayIso()

  const startNew = () => {
    setDraft(emptyDraft())
    setSubmitted(false)
    setEditing({ mode: 'new' })
  }
  const startEdit = (r: PfmeaRow) => {
    setDraft(rowToDraft(r))
    setSubmitted(false)
    setEditing({ mode: 'edit', id: r.id })
  }
  const cancel = () => setEditing(null)
  const save = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    const { row } = validation
    if (!row || !editing) return
    if (editing.mode === 'new') update((prev) => [...prev, { ...row, id: uid() }])
    else update((prev) => prev.map((r) => (r.id === editing.id ? { ...row, id: r.id } : r)))
    setEditing(null)
  }
  // Two-step delete: the first click arms the button, the second removes the row.
  const [armedDelete, setArmedDelete] = useState<string | null>(null)
  const remove = (r: PfmeaRow) => {
    if (armedDelete !== r.id) {
      setArmedDelete(r.id)
      return
    }
    setArmedDelete(null)
    update((prev) => prev.filter((x) => x.id !== r.id))
    if (editing?.mode === 'edit' && editing.id === r.id) setEditing(null)
  }

  const set = <K extends keyof PfmeaDraft>(k: K) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value as PfmeaDraft[K] }))
  const text = (k: keyof PfmeaDraft, label: string) => (
    <div>
      <Field label={label} value={draft[k]} onChange={set(k)} aria-invalid={!!errors[k]} />
      {errors[k] && <small className="q-error">{errors[k]}</small>}
    </div>
  )
  const ratingField = (k: keyof PfmeaDraft, label: string, hint?: string) => (
    <div>
      <Field label={label} type="number" min={1} max={10} step={1} inputMode="numeric" value={draft[k]} onChange={set(k)} aria-invalid={!!errors[k]} hint={hint} />
      {errors[k] && <small className="q-error">{errors[k]}</small>}
    </div>
  )

  const errorList = Object.values(errors)

  return (
    <div className="stack">
      <div className="grid grid-4">
        <Stat label="Failure modes" value={rows.length} />
        <Stat label="High AP (before)" value={counts.before.H} tone={counts.before.H ? 'bad' : 'good'} />
        <Stat label="High AP (after actions)" value={counts.after.H} tone={counts.after.H ? 'bad' : 'good'} />
        <Stat label="Max RPN" value={rows.length ? Math.max(...rows.map(rowRpn)) : '—'} hint="RPN is shown for reference; AP drives priority" />
      </div>

      <Card title="Action Priority before / after actions">
        <div className="table-wrap">
          <table aria-label="Action Priority counts">
            <thead>
              <tr>
                <th>AP</th>
                <th className="num">Before</th>
                <th className="num">After</th>
              </tr>
            </thead>
            <tbody>
              {(['H', 'M', 'L'] as const).map((ap) => (
                <tr key={ap}>
                  <td>
                    <ApBadge ap={ap} /> {AP_LABEL[ap]}
                  </td>
                  <td className="num" data-testid={`count-before-${ap}`}>{counts.before[ap]}</td>
                  <td className="num" data-testid={`count-after-${ap}`}>{counts.after[ap]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted q-small">"After" uses the after-action ratings; any blank after-rating keeps the original value.</p>
      </Card>

      {editing && (
        <Card title={editing.mode === 'new' ? 'New failure mode' : 'Edit failure mode'}>
          <form onSubmit={save} noValidate className="stack" aria-label="PFMEA row editor">
            <div className="form-grid">
              {text('step', 'Process step')}
              {text('func', 'Function / requirement')}
              {text('failureMode', 'Failure mode')}
              {text('effect', 'Effect of failure')}
              {ratingField('s', 'Severity (S)', '1–10')}
              {text('cause', 'Cause of failure')}
              {ratingField('o', 'Occurrence (O)', '1–10')}
              {text('prevention', 'Prevention controls')}
              {text('detectionControls', 'Detection controls')}
              {ratingField('d', 'Detection (D)', '1–10')}
            </div>
            <div className="row" aria-live="polite">
              {preview ? (
                <>
                  <span>
                    RPN <strong data-testid="preview-rpn">{preview.rpn}</strong>
                  </span>
                  <span>
                    AP <ApBadge ap={preview.ap} />
                  </span>
                </>
              ) : (
                <span className="muted">Enter S, O and D (1–10) to see RPN and Action Priority.</span>
              )}
            </div>
            <h3>Actions</h3>
            <div className="form-grid">
              <div className="q-span-2">
                <TextAreaField label="Recommended action" value={draft.action} onChange={set('action')} />
              </div>
              {text('owner', 'Owner')}
              <div>
                <Field label="Due date" type="date" value={draft.due} onChange={set('due')} />
                {errors.due && <small className="q-error">{errors.due}</small>}
              </div>
              <SelectField label="Status" value={draft.status} onChange={set('status')} options={ACTION_STATUSES} />
              {ratingField('sAfter', 'Severity after action', 'blank = unchanged')}
              {ratingField('oAfter', 'Occurrence after action', 'blank = unchanged')}
              {ratingField('dAfter', 'Detection after action', 'blank = unchanged')}
            </div>
            {errorList.length > 0 && (
              <div className="callout bad" role="alert">
                <strong>Fix before saving:</strong>
                <ul className="q-tight">
                  {errorList.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="row">
              <Button type="submit" variant="primary">
                Save row
              </Button>
              <Button onClick={cancel}>Cancel</Button>
            </div>
          </form>
        </Card>
      )}

      <Card
        title="PFMEA worksheet"
        actions={
          <>
            <Button variant="primary" onClick={startNew}>
              Add failure mode
            </Button>
            <Button onClick={() => downloadCsv(`pfmea-${today}.csv`, pfmeaCsvRows(visible), PFMEA_CSV_COLUMNS)} disabled={!rows.length}>
              Export CSV
            </Button>
          </>
        }
      >
        <div className="form-grid q-toolbar">
          <SelectField label="Filter by AP" value={apFilter} onChange={(e) => setApFilter(e.target.value as ActionPriority | 'All')} options={['All', 'H', 'M', 'L']} />
          <SelectField label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as ActionStatus | 'All')} options={['All', ...ACTION_STATUSES]} />
          <SelectField label="Sort by" value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)} options={SORT_OPTIONS} />
          <SelectField
            label="Sort direction"
            value={sortDir}
            onChange={(e) => setSortDir(e.target.value as SortDir)}
            options={[
              { value: 'desc', label: 'Descending' },
              { value: 'asc', label: 'Ascending' },
            ]}
          />
        </div>
        {visible.length === 0 ? (
          <EmptyState>{rows.length ? 'No rows match the filters.' : 'No failure modes yet. Add one to start the worksheet.'}</EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="q-pfmea" aria-label="PFMEA rows">
              <thead>
                <tr>
                  <th>Process step</th>
                  <th>Failure mode / effect</th>
                  <th>Cause / controls</th>
                  <th className="num">S</th>
                  <th className="num">O</th>
                  <th className="num">D</th>
                  <th className="num">RPN</th>
                  <th>AP</th>
                  <th>Action</th>
                  <th>Status</th>
                  <th className="num">S/O/D after</th>
                  <th className="num">RPN after</th>
                  <th>AP after</th>
                  <th>
                    <span className="q-sr-only">Row actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const ap = rowAp(r)
                  const re = isReRated(r)
                  const overdue = isOverdue(r, today)
                  return (
                    <tr key={r.id} data-row-id={r.id}>
                      <td>
                        <strong>{r.step}</strong>
                        {r.func && <div className="muted q-small">{r.func}</div>}
                      </td>
                      <td>
                        {r.failureMode}
                        {r.effect && <div className="muted q-small">→ {r.effect}</div>}
                      </td>
                      <td className="q-small">
                        {r.cause}
                        {(r.prevention || r.detectionControls) && (
                          <div className="muted">
                            {r.prevention && <>P: {r.prevention}</>}
                            {r.prevention && r.detectionControls && <br />}
                            {r.detectionControls && <>D: {r.detectionControls}</>}
                          </div>
                        )}
                      </td>
                      <td className="num" data-col="s">{r.s}</td>
                      <td className="num" data-col="o">{r.o}</td>
                      <td className="num" data-col="d">{r.d}</td>
                      <td className="num" data-col="rpn">{rowRpn(r)}</td>
                      <td data-col="ap">
                        <ApBadge ap={ap} />
                      </td>
                      <td className="q-small">
                        {r.action || <span className="muted">—</span>}
                        {(r.owner || r.due) && (
                          <div className={overdue ? 'q-overdue' : 'muted'}>
                            {r.owner}
                            {r.owner && r.due && ' · '}
                            {r.due}
                            {overdue && ' (overdue)'}
                          </div>
                        )}
                      </td>
                      <td>
                        <Badge tone={r.status === 'Done' ? 'good' : r.status === 'In progress' ? 'info' : 'neutral'}>{r.status}</Badge>
                      </td>
                      <td className="num">{re ? `${r.sAfter ?? r.s}/${r.oAfter ?? r.o}/${r.dAfter ?? r.d}` : '—'}</td>
                      <td className="num" data-col="rpn-after">{re ? rowAfterRpn(r) : '—'}</td>
                      <td data-col="ap-after">{re ? <ApBadge ap={rowAfterAp(r)} /> : <span className="muted">—</span>}</td>
                      <td>
                        <div className="row q-nowrap">
                          <Button variant="ghost" onClick={() => startEdit(r)} aria-label={`Edit ${r.failureMode}`}>
                            Edit
                          </Button>
                          <Button variant={armedDelete === r.id ? 'danger' : 'ghost'} onClick={() => remove(r)} aria-label={`${armedDelete === r.id ? 'Confirm delete' : 'Delete'} ${r.failureMode}`}>
                            {armedDelete === r.id ? 'Confirm delete' : 'Delete'}
                          </Button>
                        </div>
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
