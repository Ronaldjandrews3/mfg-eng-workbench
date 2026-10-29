import { Card, Field, SelectField, TextAreaField } from '../../components/ui'
import type { SpcDataset } from './model'
import type { Analysis } from './stats'

const N_OPTIONS = Array.from({ length: 10 }, (_, i) => ({
  value: String(i + 1),
  label: i === 0 ? '1 (individuals, I-MR)' : `${i + 1} (X̄-R)`,
}))

interface Props {
  dataset: SpcDataset
  analysis: Analysis
  onChange: (patch: Partial<SpcDataset>) => void
}

export function DatasetEditor({ dataset, analysis, onChange }: Props) {
  const { parsed, values, chart } = analysis
  const subgroupCount = chart ? chart.subgroups.length : Math.floor(values.length / dataset.n)
  return (
    <Card title="Dataset">
      <div className="stack">
        <div className="form-grid">
          <Field label="Dataset name" value={dataset.name} onChange={(e) => onChange({ name: e.target.value })} />
          <Field label="Characteristic" value={dataset.characteristic} placeholder="e.g. Shaft diameter" onChange={(e) => onChange({ characteristic: e.target.value })} />
          <Field label="Unit" value={dataset.unit} onChange={(e) => onChange({ unit: e.target.value })} />
          <SelectField label="Subgroup size (n)" value={String(dataset.n)} options={N_OPTIONS} onChange={(e) => onChange({ n: Number(e.target.value) })} />
          <Field label="LSL" inputMode="decimal" value={dataset.lsl} placeholder="none" suffix={dataset.unit} onChange={(e) => onChange({ lsl: e.target.value })} />
          <Field label="USL" inputMode="decimal" value={dataset.usl} placeholder="none" suffix={dataset.unit} onChange={(e) => onChange({ usl: e.target.value })} />
          <Field label="Target (optional)" inputMode="decimal" value={dataset.target} placeholder="none" suffix={dataset.unit} onChange={(e) => onChange({ target: e.target.value })} />
        </div>
        {analysis.specCheck.errors.length > 0 && (
          <div className="callout bad" role="alert">
            {analysis.specCheck.errors.map((e) => (
              <div key={e}>{e}</div>
            ))}
          </div>
        )}
        <TextAreaField
          label="Measurements"
          rows={8}
          spellCheck={false}
          value={dataset.raw}
          placeholder="Paste values in time order. Newlines, commas, tabs or spaces all work; one subgroup per row is easiest to read."
          onChange={(e) => onChange({ raw: e.target.value })}
          style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.85rem' }}
        />
        <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }} aria-live="polite">
          {parsed.values.length} value{parsed.values.length === 1 ? '' : 's'} read · {subgroupCount} {dataset.n === 1 ? 'individual points' : `subgroups of ${dataset.n}`} analysed
        </p>
        {parsed.invalid.length > 0 && (
          <div className="callout warn" role="status">
            Ignored {parsed.invalid.length} non-numeric token{parsed.invalid.length === 1 ? '' : 's'}: {parsed.invalid.slice(0, 10).join(', ')}
            {parsed.invalid.length > 10 ? ', …' : ''}
          </div>
        )}
        {parsed.warnings.map((w) => (
          <div key={w} className="callout warn" role="alert">
            {w}
          </div>
        ))}
        {analysis.notes.map((n) => (
          <div key={n} className="callout warn" role="status">
            {n}
          </div>
        ))}
      </div>
    </Card>
  )
}
