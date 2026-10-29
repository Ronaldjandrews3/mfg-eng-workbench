import { useState, type FormEvent } from 'react'
import { Badge, Button, Card, EmptyState, Field, SelectField, TextAreaField, type Tone } from '../../components/ui'
import { downloadCsv } from '../../lib/csv'
import { uid } from '../../lib/storage'
import {
  AFFECTED_DOCS,
  ECN_REASONS,
  ECN_STATUSES,
  PRIORITIES,
  createEcn,
  deleteEcn,
  describeEffectivity,
  ecnCsvRows,
  filterEcns,
  isOverdue,
  nextStatuses,
  parsePartNumbers,
  requiresComment,
  toDraft,
  transitionEcn,
  type AffectedDoc,
  type Ecn,
  type EcnDraft,
  type EcnFilter,
  type EcnReason,
  type EcnStatus,
  type Priority,
} from './logic'
import type { ChangesStore } from './useChangesStore'

export type EcnView = { kind: 'list' } | { kind: 'new' } | { kind: 'detail'; id: string } | { kind: 'edit'; id: string }

const STATUS_TONE: Record<EcnStatus, Tone> = {
  Draft: 'neutral',
  Submitted: 'info',
  'Under review': 'warn',
  Approved: 'good',
  Rejected: 'bad',
  Implemented: 'good',
  Closed: 'neutral',
}
const PRIORITY_TONE: Record<Priority, Tone> = { Low: 'neutral', Medium: 'info', High: 'warn', Critical: 'bad' }

/** Button label for moving *to* a status. */
const ACTION_LABEL: Record<EcnStatus, string> = {
  Draft: 'Return to draft',
  Submitted: 'Submit',
  'Under review': 'Start review',
  Approved: 'Approve',
  Rejected: 'Reject',
  Implemented: 'Mark implemented',
  Closed: 'Close',
}

export function StatusBadge({ status }: { status: EcnStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{status}</Badge>
}

const emptyDraft = (): EcnDraft => ({
  title: '',
  partNumbers: [],
  revFrom: '',
  revTo: '',
  reason: 'Process improvement',
  description: '',
  affectedDocs: [],
  requester: '',
  priority: 'Medium',
  effectivity: 'date',
  effectiveDate: '',
})

export function EcnTab({ store, view, setView }: { store: ChangesStore; view: EcnView; setView: (v: EcnView) => void }) {
  const { ecns, counters, setEcns, setCounters } = store
  const [flash, setFlash] = useState('')

  if (view.kind === 'new') {
    return (
      <EcnForm
        initial={emptyDraft()}
        submitLabel="Create ECN"
        onCancel={() => setView({ kind: 'list' })}
        onSubmit={(draft) => {
          const { ecn, counters: next } = createEcn(draft, counters, ecns, new Date(), uid())
          setEcns([...ecns, ecn])
          setCounters(next)
          setFlash(`Created ${ecn.number}`)
          setView({ kind: 'detail', id: ecn.id })
        }}
      />
    )
  }

  const current = view.kind === 'detail' || view.kind === 'edit' ? ecns.find((e) => e.id === view.id) : undefined
  if ((view.kind === 'detail' || view.kind === 'edit') && !current) {
    return (
      <EmptyState>
        That change notice no longer exists. <Button onClick={() => setView({ kind: 'list' })}>Back to list</Button>
      </EmptyState>
    )
  }

  if (view.kind === 'edit' && current) {
    return (
      <EcnForm
        heading={`Edit ${current.number}`}
        initial={toDraft(current)}
        submitLabel="Save changes"
        onCancel={() => setView({ kind: 'detail', id: current.id })}
        onSubmit={(d) => {
          setEcns(ecns.map((e) => (e.id === current.id ? { ...e, ...d } : e)))
          setFlash(`Saved ${current.number}`)
          setView({ kind: 'detail', id: current.id })
        }}
      />
    )
  }

  if (view.kind === 'detail' && current) {
    return (
      <EcnDetail
        ecn={current}
        store={store}
        flash={flash}
        onBack={() => {
          setFlash('')
          setView({ kind: 'list' })
        }}
        onEdit={() => {
          setFlash('')
          setView({ kind: 'edit', id: current.id })
        }}
        onDelete={() => {
          const r = deleteEcn(ecns, counters, current.id)
          setEcns(r.ecns)
          setCounters(r.counters)
          setFlash('')
          setView({ kind: 'list' })
        }}
        onChange={(next) => {
          setFlash('')
          setEcns(ecns.map((e) => (e.id === next.id ? next : e)))
        }}
      />
    )
  }

  return <EcnList ecns={ecns} onNew={() => setView({ kind: 'new' })} onOpen={(id) => setView({ kind: 'detail', id })} />
}

function EcnList({ ecns, onNew, onOpen }: { ecns: Ecn[]; onNew: () => void; onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState<EcnFilter>({ query: '', status: 'All', priority: 'All' })
  const rows = filterEcns(ecns, filter).sort((a, b) => (a.number < b.number ? 1 : -1))

  return (
    <Card
      title="Engineering change notices"
      actions={
        <>
          <Button onClick={() => downloadCsv('change-notices.csv', ecnCsvRows(rows))} disabled={rows.length === 0}>
            Export CSV
          </Button>
          <Button variant="primary" onClick={onNew}>
            New ECN
          </Button>
        </>
      }
    >
      <div className="form-grid" style={{ marginBottom: 12 }}>
        <Field label="Search" type="search" placeholder="Number, title, part…" value={filter.query} onChange={(e) => setFilter({ ...filter, query: e.target.value })} />
        <SelectField label="Status filter" options={['All', ...ECN_STATUSES]} value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as EcnFilter['status'] })} />
        <SelectField label="Priority filter" options={['All', ...PRIORITIES]} value={filter.priority} onChange={(e) => setFilter({ ...filter, priority: e.target.value as EcnFilter['priority'] })} />
      </div>
      {rows.length === 0 ? (
        <EmptyState>{ecns.length === 0 ? 'No change notices yet. Create the first one with “New ECN”.' : 'No change notices match these filters.'}</EmptyState>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Number</th>
                <th>Title</th>
                <th>Part(s)</th>
                <th>Rev</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Effectivity</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td>
                    <button type="button" className="changes-link" onClick={() => onOpen(e.id)}>
                      {e.number}
                    </button>
                  </td>
                  <td>{e.title}</td>
                  <td>{e.partNumbers.join(', ') || '—'}</td>
                  <td>
                    {e.revFrom || '—'} → {e.revTo || '—'}
                  </td>
                  <td>
                    <Badge tone={PRIORITY_TONE[e.priority]}>{e.priority}</Badge>
                  </td>
                  <td>
                    <StatusBadge status={e.status} />
                  </td>
                  <td>{describeEffectivity(e)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

function EcnForm({ initial, heading, submitLabel, onSubmit, onCancel }: { initial: EcnDraft; heading?: string; submitLabel: string; onSubmit: (d: EcnDraft) => void; onCancel: () => void }) {
  const [d, setD] = useState<EcnDraft>(initial)
  const [parts, setParts] = useState(initial.partNumbers.join(', '))
  const [error, setError] = useState('')
  const set = <K extends keyof EcnDraft>(k: K, v: EcnDraft[K]) => setD((prev) => ({ ...prev, [k]: v }))

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!d.title.trim()) return setError('Title is required.')
    onSubmit({ ...d, title: d.title.trim(), partNumbers: parsePartNumbers(parts), effectiveDate: d.effectivity === 'date' ? d.effectiveDate : '' })
  }

  const toggleDoc = (doc: AffectedDoc) => set('affectedDocs', d.affectedDocs.includes(doc) ? d.affectedDocs.filter((x) => x !== doc) : AFFECTED_DOCS.filter((x) => x === doc || d.affectedDocs.includes(x)))

  return (
    <Card title={heading ?? 'New engineering change notice'}>
      <form className="stack" onSubmit={submit} noValidate>
        {error && (
          <div className="callout bad" role="alert">
            {error}
          </div>
        )}
        <Field label="Title" value={d.title} onChange={(e) => set('title', e.target.value)} required />
        <div className="form-grid">
          <Field label="Part number(s)" hint="Comma-separated" value={parts} onChange={(e) => setParts(e.target.value)} />
          <Field label="Revision from" value={d.revFrom} onChange={(e) => set('revFrom', e.target.value)} />
          <Field label="Revision to" value={d.revTo} onChange={(e) => set('revTo', e.target.value)} />
          <SelectField label="Reason" options={ECN_REASONS} value={d.reason} onChange={(e) => set('reason', e.target.value as EcnReason)} />
          <SelectField label="Priority" options={PRIORITIES} value={d.priority} onChange={(e) => set('priority', e.target.value as Priority)} />
          <Field label="Requester" value={d.requester} onChange={(e) => set('requester', e.target.value)} />
        </div>
        <TextAreaField label="Description" value={d.description} onChange={(e) => set('description', e.target.value)} />
        <fieldset className="changes-fieldset">
          <legend>Affected documents</legend>
          <div className="changes-checks">
            {AFFECTED_DOCS.map((doc) => (
              <label key={doc}>
                <input type="checkbox" checked={d.affectedDocs.includes(doc)} onChange={() => toggleDoc(doc)} /> {doc}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="changes-fieldset">
          <legend>Effectivity</legend>
          <div className="row">
            <label>
              <input type="radio" name="effectivity" checked={d.effectivity === 'date'} onChange={() => set('effectivity', 'date')} /> Effective date
            </label>
            <label>
              <input type="radio" name="effectivity" checked={d.effectivity === 'use-up'} onChange={() => set('effectivity', 'use-up')} /> Use up existing stock
            </label>
          </div>
          {d.effectivity === 'date' && (
            <div style={{ maxWidth: 220, marginTop: 8 }}>
              <Field label="Effective from" type="date" value={d.effectiveDate} onChange={(e) => set('effectiveDate', e.target.value)} />
            </div>
          )}
        </fieldset>
        <div className="row">
          <Button type="submit" variant="primary">
            {submitLabel}
          </Button>
          <Button onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </Card>
  )
}

function EcnDetail({
  ecn,
  store,
  flash,
  onBack,
  onEdit,
  onDelete,
  onChange,
}: {
  ecn: Ecn
  store: ChangesStore
  flash: string
  onBack: () => void
  onEdit: () => void
  onDelete: () => void
  onChange: (e: Ecn) => void
}) {
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const options = nextStatuses(ecn.status)
  const linked = store.actions.filter((a) => a.ecnNumber === ecn.number)
  const now = new Date()

  function move(to: EcnStatus) {
    try {
      onChange(transitionEcn(ecn, to, new Date(), comment))
      setComment('')
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="stack">
      <div className="row">
        <Button variant="ghost" onClick={onBack}>
          ← All change notices
        </Button>
      </div>
      {flash && (
        <div className="callout good" role="status">
          {flash}
        </div>
      )}
      <Card
        title={`${ecn.number} — ${ecn.title}`}
        actions={
          <>
            <StatusBadge status={ecn.status} />
            <Button onClick={onEdit}>Edit</Button>
            {confirmDelete ? (
              <>
                <Button variant="danger" onClick={onDelete}>
                  Confirm delete
                </Button>
                <Button onClick={() => setConfirmDelete(false)}>Keep</Button>
              </>
            ) : (
              <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                Delete
              </Button>
            )}
          </>
        }
      >
        <dl className="changes-dl">
          <dt>Number</dt>
          <dd data-testid="ecn-number">{ecn.number}</dd>
          <dt>Status</dt>
          <dd>{ecn.status}</dd>
          <dt>Part number(s)</dt>
          <dd>{ecn.partNumbers.join(', ') || '—'}</dd>
          <dt>Revision</dt>
          <dd>
            {ecn.revFrom || '—'} → {ecn.revTo || '—'}
          </dd>
          <dt>Reason</dt>
          <dd>{ecn.reason}</dd>
          <dt>Priority</dt>
          <dd>
            <Badge tone={PRIORITY_TONE[ecn.priority]}>{ecn.priority}</Badge>
          </dd>
          <dt>Requester</dt>
          <dd>{ecn.requester || '—'}</dd>
          <dt>Effectivity</dt>
          <dd>{describeEffectivity(ecn)}</dd>
          <dt>Affected documents</dt>
          <dd>{ecn.affectedDocs.length ? ecn.affectedDocs.join(', ') : 'None selected'}</dd>
          <dt>Description</dt>
          <dd className="changes-pre">{ecn.description || '—'}</dd>
        </dl>
      </Card>

      <Card title="Workflow">
        {options.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            This change is {ecn.status.toLowerCase()}; no further transitions.
          </p>
        ) : (
          <div className="stack">
            <TextAreaField label={options.some(requiresComment) ? 'Comment (required to reject)' : 'Comment (optional)'} value={comment} onChange={(e) => setComment(e.target.value)} />
            {error && (
              <div className="callout bad" role="alert">
                {error}
              </div>
            )}
            <div className="row">
              {options.map((to) => (
                <Button key={to} variant={to === 'Rejected' ? 'danger' : 'primary'} onClick={() => move(to)}>
                  {ACTION_LABEL[to]}
                </Button>
              ))}
            </div>
          </div>
        )}
      </Card>

      <Card title="History">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Change</th>
                <th>Comment</th>
              </tr>
            </thead>
            <tbody>
              {[...ecn.history].reverse().map((h, i) => (
                <tr key={`${h.at}-${i}`}>
                  <td>{h.at ? new Date(h.at).toLocaleString() : '—'}</td>
                  <td>{h.from ? `${h.from} → ${h.to}` : `Created (${h.to})`}</td>
                  <td>{h.comment ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {linked.length > 0 && (
        <Card title="Linked action items">
          <ul className="changes-list">
            {linked.map((a) => (
              <li key={a.id}>
                {a.title} — {a.owner || 'unassigned'}, due {a.due || '—'} {a.status === 'Done' ? <Badge tone="good">Done</Badge> : isOverdue(a, now) ? <Badge tone="bad">Overdue</Badge> : <Badge>Open</Badge>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
