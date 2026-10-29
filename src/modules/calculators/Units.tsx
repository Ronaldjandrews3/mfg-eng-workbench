import { Card, SelectField } from '../../components/ui'
import { fmt } from '../../lib/format'
import { usePersistentState } from '../../lib/storage'
import { UNIT_CATEGORIES, convertAll, parseNum, sig } from './lib'
import { Formula, InputError, NumField } from './parts'
import { DEFAULT_UNITS, KEYS, withDefaults, type UnitsState } from './state'

export default function UnitConverter() {
  const [stored, setState] = usePersistentState<UnitsState>(KEYS.units, DEFAULT_UNITS)
  const s = withDefaults(stored, DEFAULT_UNITS)
  const category = UNIT_CATEGORIES.find((c) => c.id === s.category) ?? UNIT_CATEGORIES[0]
  const from = category.units.some((u) => u.id === s.from) ? s.from : category.units[0].id
  const update = (patch: Partial<UnitsState>) => setState((prev) => ({ ...withDefaults(prev, DEFAULT_UNITS), ...patch }))
  const result = convertAll(category.id, parseNum(s.value), from)

  return (
    <Card title="Unit conversion">
      <div className="stack">
        <div className="form-grid">
          <SelectField
            label="Quantity"
            options={UNIT_CATEGORIES.map((c) => ({ value: c.id, label: c.label }))}
            value={category.id}
            onChange={(e) => {
              const next = UNIT_CATEGORIES.find((c) => c.id === e.target.value) ?? UNIT_CATEGORIES[0]
              update({ category: next.id, from: next.units[0].id })
            }}
          />
          <NumField label="Value" value={s.value} onChange={(x) => update({ value: x })} />
          <SelectField label="From unit" options={category.units.map((u) => ({ value: u.id, label: u.label }))} value={from} onChange={(e) => update({ from: e.target.value })} />
        </div>
        {!result.ok && <InputError>{result.error}</InputError>}
        <div className="table-wrap">
          <table aria-label="Conversion results">
            <thead>
              <tr>
                <th>Unit</th>
                <th className="num">Value</th>
              </tr>
            </thead>
            <tbody>
              {category.units.map((u, i) => (
                <tr key={u.id} style={u.id === from ? { fontWeight: 600 } : undefined}>
                  <td>{u.label}</td>
                  <td className="num" data-testid={`conv-${u.id}`}>
                    {result.ok ? fmt(sig(result.value[i].value, 6), 12) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Formula>{category.note} Results shown to 6 significant figures.</Formula>
      </div>
    </Card>
  )
}
