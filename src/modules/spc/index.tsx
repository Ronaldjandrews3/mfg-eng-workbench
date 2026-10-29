import { useMemo } from 'react'
import { Button, EmptyState, PageHeader, SelectField } from '../../components/ui'
import { uid, usePersistentState } from '../../lib/storage'
import { DatasetEditor } from './DatasetEditor'
import { ACTIVE_KEY, DATASETS_KEY, newDataset, SAMPLE_DATASETS, sanitizeDatasets, type SpcDataset } from './model'
import { Results } from './Results'
import { analyze } from './stats'
import './spc.css'

export default function SpcPage() {
  const [stored, setStored] = usePersistentState<SpcDataset[]>(DATASETS_KEY, SAMPLE_DATASETS)
  const [activeId, setActiveId] = usePersistentState<string | null>(ACTIVE_KEY, SAMPLE_DATASETS[0].id)
  const datasets = useMemo(() => sanitizeDatasets(stored), [stored])
  const active = datasets.find((d) => d.id === activeId) ?? datasets[0] ?? null
  const analysis = useMemo(() => (active ? analyze(active) : null), [active])

  const update = (patch: Partial<SpcDataset>) => {
    if (!active) return
    setStored(datasets.map((d) => (d.id === active.id ? { ...d, ...patch } : d)))
  }

  const add = () => {
    const d = newDataset(uid(), `Dataset ${datasets.length + 1}`)
    setStored([...datasets, d])
    setActiveId(d.id)
  }

  const remove = () => {
    if (!active) return
    const rest = datasets.filter((d) => d.id !== active.id)
    setStored(rest)
    setActiveId(rest[0]?.id ?? null)
  }

  const restoreSamples = () => {
    const missing = SAMPLE_DATASETS.filter((s) => !datasets.some((d) => d.id === s.id))
    setStored([...datasets, ...missing])
    setActiveId(SAMPLE_DATASETS[0].id)
  }

  const hasAllSamples = SAMPLE_DATASETS.every((s) => datasets.some((d) => d.id === s.id))

  return (
    <div className="stack">
      <PageHeader
        title="SPC & Capability"
        subtitle="Control charts with run-rule detection and Cp / Cpk / Pp / Ppk. Data stays in this browser."
        actions={
          <>
            <Button variant="primary" onClick={add}>
              New dataset
            </Button>
            {!hasAllSamples && <Button onClick={restoreSamples}>Restore sample data</Button>}
          </>
        }
      />

      {!active || !analysis ? (
        <EmptyState>No datasets. Create a new dataset or restore the sample data to get started.</EmptyState>
      ) : (
        <>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div style={{ minWidth: 240, flex: '1 1 240px', maxWidth: 420 }}>
              <SelectField label="Active dataset" value={active.id} options={datasets.map((d) => ({ value: d.id, label: d.name || '(unnamed)' }))} onChange={(e) => setActiveId(e.target.value)} />
            </div>
            <Button variant="danger" onClick={remove} aria-label={`Delete dataset ${active.name}`}>
              Delete dataset
            </Button>
          </div>
          <DatasetEditor key={active.id} dataset={active} analysis={analysis} onChange={update} />
          <Results dataset={active} analysis={analysis} />
        </>
      )}
    </div>
  )
}
