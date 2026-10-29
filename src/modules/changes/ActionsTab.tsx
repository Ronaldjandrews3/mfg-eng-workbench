import { useState, type FormEvent } from 'react'
import { Badge, Button, Card, EmptyState, Field, SelectField, Stat } from '../../components/ui'
import { uid } from '../../lib/storage'
import { ACTION_SOURCES, isDueToday, isOverdue, markDone, reopen, sortActions, type ActionItem, type ActionSource } from './logic'
import type { ChangesStore } from './useChangesStore'

type Show = 'Open' | 'All' | 'Done'

export function ActionsTab({ store, onOpenEcn }: { store: ChangesStore; onOpenEcn: (number: string) => void }) {
  const { actions, setActions, ecns } = store
  const now = new Date()
  const [show, setShow] = useState<Show>('All')
  const [title, setTitle] = useState('')
  const [owner, setOwner] = useState('')
  const [due, setDue] = useState('')
  const [source, setSource] = useState<ActionSource>('Other')
  const [ecnNumber, setEcnNumber] = useState('')
  const [error, setError] = useState('')

  const open = actions.filter((a) => a.status === 'Open')
  const overdue = actions.filter((a) => isOverdue(a, now))
  const dueToday = actions.filter((a) => isDueToday(a, now))
  const rows = sortActions(show === 'All' ? actions : actions.filter((a) => a.status === show))
  const ecnNumbers = new Set(ecns.map((e) => e.number))

  function add(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return setError('Title is required.')
    const item: ActionItem = {
      id: uid(),
      title: title.trim(),
      owner: owner.trim(),
      due,
      source,
      ecnNumber,
      status: 'Open',
      createdAt: new Date().toISOString(),
    }
    setActions([...actions, item])
    setTitle('')
    setOwner('')
    setDue('')
    setEcnNumber('')
    setError('')
  }

  const update = (id: string, fn: (a: ActionItem) => ActionItem) => setActions(actions.map((a) => (a.id === id ? fn(a) : a)))

  return (
    <div className="stack">
      <div className="grid grid-4">
        <Stat label="Open actions" value={open.length} tone="info" />
        <Stat label="Overdue" value={overdue.length} tone={overdue.length > 0 ? 'bad' : 'good'} />
        <Stat label="Due today" value={dueToday.length} tone={dueToday.length > 0 ? 'warn' : 'neutral'} />
        <Stat label="Done" value={actions.length - open.length} />
      </div>

      <Card title="Add action item">
        <form onSubmit={add} noValidate className="stack">
          {error && (
            <div className="callout bad" role="alert">
              {error}
            </div>
          )}
          <div className="form-grid">
            <Field label="Action title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Field label="Owner" value={owner} onChange={(e) => setOwner(e.target.value)} />
            <Field label="Due date" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            <SelectField label="Source" options={ACTION_SOURCES} value={source} onChange={(e) => setSource(e.target.value as ActionSource)} />
            <SelectField
              label="Linked ECN"
              options={[{ value: '', label: '— none —' }, ...[...ecns].sort((a, b) => (a.number < b.number ? 1 : -1)).map((e) => ({ value: e.number, label: `${e.number} · ${e.title}` }))]}
              value={ecnNumber}
              onChange={(e) => {
                setEcnNumber(e.target.value)
                if (e.target.value) setSource('ECN')
              }}
            />
            <Button type="submit" variant="primary">
              Add action
            </Button>
          </div>
        </form>
      </Card>

      <Card
        title="Action items"
        actions={
          <div style={{ minWidth: 140 }}>
            <SelectField label="Show" options={['All', 'Open', 'Done']} value={show} onChange={(e) => setShow(e.target.value as Show)} />
          </div>
        }
      >
        <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
          Overdue = still open and the due date is before today’s date on this device (an item due today is not overdue).
        </p>
        {rows.length === 0 ? (
          <EmptyState>{actions.length === 0 ? 'No action items yet.' : 'Nothing to show for this filter.'}</EmptyState>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Owner</th>
                  <th>Due</th>
                  <th>Source</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const late = isOverdue(a, now)
                  return (
                    <tr key={a.id} className={late ? 'changes-overdue' : a.status === 'Done' ? 'changes-done' : undefined} data-testid="action-row">
                      <td>{a.title}</td>
                      <td>{a.owner || '—'}</td>
                      <td>
                        {a.due || '—'} {late && <Badge tone="bad">Overdue</Badge>}
                        {isDueToday(a, now) && <Badge tone="warn">Due today</Badge>}
                      </td>
                      <td>
                        {a.source}
                        {a.ecnNumber && (
                          <>
                            {' · '}
                            {ecnNumbers.has(a.ecnNumber) ? (
                              <button type="button" className="changes-link" onClick={() => onOpenEcn(a.ecnNumber)}>
                                {a.ecnNumber}
                              </button>
                            ) : (
                              a.ecnNumber
                            )}
                          </>
                        )}
                      </td>
                      <td>{a.status === 'Done' ? <Badge tone="good">Done</Badge> : <Badge tone="info">Open</Badge>}</td>
                      <td>
                        <div className="row" style={{ flexWrap: 'nowrap' }}>
                          {a.status === 'Open' ? (
                            <Button onClick={() => update(a.id, (x) => markDone(x, new Date()))} aria-label={`Mark done: ${a.title}`}>
                              Mark done
                            </Button>
                          ) : (
                            <Button variant="ghost" onClick={() => update(a.id, reopen)} aria-label={`Reopen: ${a.title}`}>
                              Reopen
                            </Button>
                          )}
                          <Button variant="ghost" onClick={() => setActions(actions.filter((x) => x.id !== a.id))} aria-label={`Delete: ${a.title}`}>
                            Delete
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
