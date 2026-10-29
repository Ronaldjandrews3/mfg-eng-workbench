import { useState, type FormEvent, type ReactNode } from 'react'
import { Badge, Button, Card, EmptyState, Field } from '../../components/ui'
import { uid } from '../../lib/storage'
import FishboneDiagram from './FishboneDiagram'
import { CATEGORIES, KEYS, addCause, causesByCategory, removeCause, sanitizeFishbones, todayIso, toggleLikely, type CategoryId, type Fishbone } from './logic'
import { useOverflowX } from './useOverflowX'
import { useSanitizedList } from './useStore'

/** Horizontal scroll box for the diagram: keeps it at a legible size on narrow screens and says so when it overflows. */
function DiagramScroller({ children }: { children: ReactNode }) {
  const [ref, overflows] = useOverflowX<HTMLDivElement>()
  return (
    <>
      {overflows && (
        <p className="muted q-small q-scroll-hint" aria-hidden="true">
          Scroll sideways to see the whole diagram →
        </p>
      )}
      <div ref={ref} className="q-fishbone-wrap" tabIndex={overflows ? 0 : undefined} role="group" aria-label="Fishbone diagram">
        {children}
      </div>
    </>
  )
}

const EMPTY_INPUTS = Object.fromEntries(CATEGORIES.map((c) => [c.id, ''])) as Record<CategoryId, string>

export default function FishboneTab() {
  const [list, update] = useSanitizedList(KEYS.fishbone, sanitizeFishbones)
  const [effect, setEffect] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [inputs, setInputs] = useState<Record<CategoryId, string>>(EMPTY_INPUTS)
  const selected = list.find((f) => f.id === selectedId) ?? null

  const create = (e: FormEvent) => {
    e.preventDefault()
    if (!effect.trim()) return
    const fb: Fishbone = { id: uid(), effect: effect.trim(), causes: [], created: todayIso() }
    update((prev) => [fb, ...prev])
    setEffect('')
    setSelectedId(fb.id)
    setInputs(EMPTY_INPUTS)
  }
  const patch = (fn: (f: Fishbone) => Fishbone) => {
    if (!selected) return
    update((prev) => prev.map((f) => (f.id === selected.id ? fn(f) : f)))
  }
  const add = (cat: CategoryId) => (e: FormEvent) => {
    e.preventDefault()
    const text = inputs[cat]
    if (!text.trim()) return
    const causeId = uid()
    patch((f) => addCause(f, cat, text, causeId))
    setInputs((s) => ({ ...s, [cat]: '' }))
  }
  const remove = () => {
    if (!selected) return
    update((prev) => prev.filter((f) => f.id !== selected.id))
    setSelectedId(null)
  }

  const grouped = selected ? causesByCategory(selected) : null

  return (
    <div className="stack">
      <Card title="New fishbone diagram">
        <form onSubmit={create} className="row q-align-end" aria-label="New fishbone">
          <div className="q-grow">
            <Field label="Problem / effect" value={effect} onChange={(e) => setEffect(e.target.value)} placeholder="e.g. Porosity in OP30 welds" />
          </div>
          <Button type="submit" variant="primary" disabled={!effect.trim()}>
            Create diagram
          </Button>
        </form>
      </Card>

      {list.length > 0 && (
        <div className="row q-saved" role="group" aria-label="Saved diagrams">
          {list.map((f) => (
            <Button key={f.id} variant={f.id === selectedId ? 'primary' : 'secondary'} onClick={() => setSelectedId(f.id)} aria-pressed={f.id === selectedId} title={f.effect || 'Untitled'}>
              {f.effect || 'Untitled'} ({f.causes.length})
            </Button>
          ))}
        </div>
      )}

      {!selected || !grouped ? (
        <EmptyState>{list.length ? 'Select a diagram above.' : 'No fishbone diagrams yet.'}</EmptyState>
      ) : (
        <>
          <Card title={`Effect: ${selected.effect}`} actions={<Button variant="danger" onClick={remove}>Delete diagram</Button>}>
            <DiagramScroller>
              <FishboneDiagram fishbone={selected} />
            </DiagramScroller>
          </Card>
          <div className="grid grid-3">
            {CATEGORIES.map((cat) => (
              <Card key={cat.id} title={cat.label}>
                <div className="stack q-gap-sm">
                  {grouped[cat.id].length === 0 ? (
                    <p className="muted q-small q-m0">No causes yet.</p>
                  ) : (
                    <ul className="q-causes" aria-label={`${cat.label} causes`}>
                      {grouped[cat.id].map((c) => (
                        <li key={c.id} className={c.likely ? 'likely' : ''}>
                          <span className="q-grow">
                            {c.text} {c.likely && <Badge tone="bad">Likely root cause</Badge>}
                          </span>
                          <span className="row q-nowrap">
                            <label className="q-check">
                              <input type="checkbox" checked={c.likely} onChange={() => patch((f) => toggleLikely(f, c.id))} />
                              Likely
                              <span className="sr-only"> root cause: {c.text}</span>
                            </label>
                            <Button variant="ghost" onClick={() => patch((f) => removeCause(f, c.id))} aria-label={`Remove cause ${c.text}`}>
                              ✕
                            </Button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <form onSubmit={add(cat.id)} className="row q-align-end" aria-label={`Add ${cat.label} cause`}>
                    <div className="q-grow">
                      <Field label={`New ${cat.label} cause`} value={inputs[cat.id]} onChange={(e) => setInputs((s) => ({ ...s, [cat.id]: e.target.value }))} />
                    </div>
                    <Button type="submit" disabled={!inputs[cat.id].trim()} aria-label={`Add ${cat.label} cause`}>
                      Add
                    </Button>
                  </form>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
