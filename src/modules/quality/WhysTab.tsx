import { useState, type FormEvent } from 'react'
import { Badge, Button, Card, EmptyState, Field, TextAreaField } from '../../components/ui'
import { uid } from '../../lib/storage'
import { KEYS, MAX_WHYS, addWhy, completeWhys, newFiveWhys, removeWhy, sanitizeWhys, setWhy, todayIso, type FiveWhys } from './logic'
import { useSanitizedList } from './useStore'

export default function WhysTab() {
  const [list, update] = useSanitizedList(KEYS.whys, sanitizeWhys)
  const [problem, setProblem] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const selected = list.find((a) => a.id === selectedId) ?? null

  const create = (e: FormEvent) => {
    e.preventDefault()
    if (!problem.trim()) return
    const a = newFiveWhys(problem, uid(), todayIso())
    update((prev) => [a, ...prev])
    setProblem('')
    setSelectedId(a.id)
    setErrors([])
  }
  const patch = (fn: (a: FiveWhys) => FiveWhys) => {
    if (!selected) return
    update((prev) => prev.map((a) => (a.id === selected.id ? fn(a) : a)))
  }
  const markComplete = () => {
    if (!selected) return
    const res = completeWhys(selected)
    setErrors(res.errors)
    if (res.ok) patch(() => res.value)
  }
  const remove = () => {
    if (!selected) return
    update((prev) => prev.filter((a) => a.id !== selected.id))
    setSelectedId(null)
  }
  const select = (id: string) => {
    setSelectedId(id)
    setErrors([])
  }

  return (
    <div className="stack">
      <Card title="New 5 Whys analysis">
        <form onSubmit={create} className="row q-align-end" aria-label="New 5 Whys">
          <div className="q-grow">
            <Field label="Problem statement" value={problem} onChange={(e) => setProblem(e.target.value)} placeholder="e.g. Line 3 press-fit rejects up from 0.2% to 1.8% since Monday" />
          </div>
          <Button type="submit" variant="primary" disabled={!problem.trim()}>
            Create analysis
          </Button>
        </form>
      </Card>

      <div className="grid grid-2 q-split">
        <Card title="Analyses">
          {list.length === 0 ? (
            <EmptyState>No 5 Whys analyses yet.</EmptyState>
          ) : (
            <ul className="q-list" aria-label="5 Whys analyses">
              {list.map((a) => (
                <li key={a.id}>
                  <button type="button" className={`q-list-item ${a.id === selectedId ? 'active' : ''}`} onClick={() => select(a.id)} aria-current={a.id === selectedId}>
                    <span className="q-list-title">{a.problem || 'Untitled'}</span>
                    <span className="row q-small">
                      <Badge tone={a.status === 'Complete' ? 'good' : 'neutral'}>{a.status}</Badge>
                      {a.rootCause && <span className="muted">Root cause: {a.rootCause}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {selected ? (
          <Card
            title="5 Whys"
            actions={
              <Badge tone={selected.status === 'Complete' ? 'good' : 'neutral'}>{selected.status}</Badge>
            }
          >
            <div className="stack">
              <TextAreaField label="Problem" value={selected.problem} onChange={(e) => patch((a) => ({ ...a, problem: e.target.value }))} />
              <ol className="q-whys">
                {selected.whys.map((w, i) => (
                  <li key={i} className="row q-align-end">
                    <div className="q-grow">
                      <Field label={`Why ${i + 1}`} value={w} onChange={(e) => patch((a) => ({ ...a, whys: setWhy(a.whys, i, e.target.value) }))} placeholder={i === 0 ? 'Why did the problem happen?' : `Why did "why ${i}" happen?`} />
                    </div>
                    <Button variant="ghost" onClick={() => patch((a) => ({ ...a, whys: removeWhy(a.whys, i) }))} disabled={selected.whys.length <= 1} aria-label={`Remove why ${i + 1}`}>
                      Remove
                    </Button>
                  </li>
                ))}
              </ol>
              <div>
                <Button onClick={() => patch((a) => ({ ...a, whys: addWhy(a.whys) }))} disabled={selected.whys.length >= MAX_WHYS}>
                  Add why
                </Button>
                <span className="muted q-small"> {selected.whys.length} of {MAX_WHYS} levels</span>
              </div>
              <TextAreaField label="Root cause" value={selected.rootCause} onChange={(e) => patch((a) => ({ ...a, rootCause: e.target.value }))} />
              <TextAreaField label="Countermeasure" value={selected.countermeasure} onChange={(e) => patch((a) => ({ ...a, countermeasure: e.target.value }))} />
              <Field label="Owner" value={selected.owner} onChange={(e) => patch((a) => ({ ...a, owner: e.target.value }))} />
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
                  <Button variant="primary" onClick={markComplete}>
                    Mark complete
                  </Button>
                ) : (
                  <Button onClick={() => patch((a) => ({ ...a, status: 'Open' }))}>Reopen</Button>
                )}
                <Button variant="danger" onClick={remove}>
                  Delete analysis
                </Button>
              </div>
            </div>
          </Card>
        ) : (
          <Card>
            <EmptyState>Select an analysis to work on it.</EmptyState>
          </Card>
        )}
      </div>
    </div>
  )
}
