import { Badge, Button, Card, EmptyState, Field, SelectField, Stat } from '../../components/ui'
import { fmt, fmtPct } from '../../lib/format'
import { usePersistentState, uid } from '../../lib/storage'
import { parseNum, stackUp, type StackDim } from './lib'
import { Formula, InputError, NumField } from './parts'
import { DEFAULT_STACK, KEYS, withDefaults, type StackRow, type StackState } from './state'

const DIRECTIONS = [
  { value: '1', label: '+ (opens gap)' },
  { value: '-1', label: '− (closes gap)' },
]

function PassBadge({ pass }: { pass: boolean | null }) {
  if (pass === null) return null
  return <Badge tone={pass ? 'good' : 'bad'}>{pass ? 'PASS' : 'FAIL'}</Badge>
}

function normalise(stored: unknown): StackState {
  const s = withDefaults(stored, DEFAULT_STACK)
  return { ...s, rows: Array.isArray(s.rows) ? s.rows : [] }
}

export default function StackCalculator() {
  const [stored, setState, reset] = usePersistentState<StackState>(KEYS.stack, DEFAULT_STACK)
  const s = normalise(stored)
  const rows = s.rows
  const update = (fn: (prev: StackState) => StackState) => setState((prev) => fn(normalise(prev)))
  const setRow = (id: string, patch: Partial<StackRow>) => update((p) => ({ ...p, rows: p.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) }))
  const addRow = () => update((p) => ({ ...p, rows: [...p.rows, { id: uid(), name: '', nominal: '', plus: '0', minus: '0', direction: '1' }] }))
  const removeRow = (id: string) => update((p) => ({ ...p, rows: p.rows.filter((r) => r.id !== id) }))

  const dims: StackDim[] = rows.map((r) => ({
    name: r.name,
    nominal: parseNum(r.nominal),
    plus: parseNum(r.plus),
    minus: parseNum(r.minus),
    direction: r.direction === '-1' ? -1 : 1,
  }))
  const result = stackUp(dims, { lsl: parseNum(s.lsl), usl: parseNum(s.usl) })
  const v = result.ok ? result.value : null

  return (
    <div className="stack">
      <Card
        title="Stack dimensions"
        actions={
          <>
            <Button onClick={addRow}>Add dimension</Button>
            <Button variant="ghost" onClick={reset}>Reset</Button>
          </>
        }
      >
        <p className="muted" style={{ marginTop: 0 }}>
          Enter tolerances as magnitudes (e.g. 20 +0.05 / −0.15 → plus 0.05, minus 0.15). Direction is + if the dimension opens the gap, − if it closes it.
        </p>
        {rows.length === 0 ? (
          <EmptyState>No dimensions yet. Add the first link of the loop.</EmptyState>
        ) : (
          <div className="calc-rows">
            {rows.map((r, i) => (
              <div key={r.id} className={`calc-row stack-row${i > 0 ? ' calc-row-divider' : ''}`}>
                <Field label={`Dim ${i + 1} name`} value={r.name} onChange={(e) => setRow(r.id, { name: e.target.value })} />
                <NumField label={`Dim ${i + 1} nominal`} value={r.nominal} onChange={(x) => setRow(r.id, { nominal: x })} />
                <NumField label={`Dim ${i + 1} plus tol`} min={0} value={r.plus} onChange={(x) => setRow(r.id, { plus: x })} />
                <NumField label={`Dim ${i + 1} minus tol`} min={0} value={r.minus} onChange={(x) => setRow(r.id, { minus: x })} />
                <SelectField label={`Dim ${i + 1} direction`} options={DIRECTIONS} value={r.direction} onChange={(e) => setRow(r.id, { direction: e.target.value === '-1' ? '-1' : '1' })} />
                <Button variant="danger" aria-label={`Remove dimension ${i + 1}`} onClick={() => removeRow(r.id)}>
                  Remove
                </Button>
              </div>
            ))}
          </div>
        )}
        <div className="form-grid" style={{ marginTop: 16 }}>
          <NumField label="Gap LSL" value={s.lsl} onChange={(x) => update((p) => ({ ...p, lsl: x }))} hint="Optional lower spec limit" />
          <NumField label="Gap USL" value={s.usl} onChange={(x) => update((p) => ({ ...p, usl: x }))} hint="Optional upper spec limit" />
        </div>
      </Card>

      <Card title="Stack results">
        <div className="stack">
          {!result.ok && <InputError>{result.error}</InputError>}
          <div className="grid grid-3">
            <Stat label="Nominal gap" value={fmt(v?.nominal, 4)} hint="Σ dᵢ · nominalᵢ" />
            <Stat label="Worst-case min" value={fmt(v?.wcMin, 4)} tone={v?.wcPass === false ? 'bad' : 'neutral'} hint="nominal − Σ(lower-side tolerances)" />
            <Stat label="Worst-case max" value={fmt(v?.wcMax, 4)} tone={v?.wcPass === false ? 'bad' : 'neutral'} hint="nominal + Σ(upper-side tolerances)" />
            <Stat label="RSS mean" value={fmt(v?.mean, 4)} hint="Σ dᵢ · (nomᵢ + (plusᵢ − minusᵢ)/2)" />
            <Stat label="RSS min" value={fmt(v?.rssMin, 4)} tone={v?.rssPass === false ? 'bad' : 'neutral'} hint="mean − √Σ((plusᵢ + minusᵢ)/2)²" />
            <Stat label="RSS max" value={fmt(v?.rssMax, 4)} tone={v?.rssPass === false ? 'bad' : 'neutral'} hint="mean + √Σ((plusᵢ + minusᵢ)/2)²" />
          </div>
          {v && (v.wcPass !== null || v.rssPass !== null) && (
            <div className="row">
              <span>Worst case vs spec:</span> <PassBadge pass={v.wcPass} />
              <span style={{ marginLeft: 12 }}>RSS vs spec:</span> <PassBadge pass={v.rssPass} />
            </div>
          )}
          {v && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Dimension</th>
                    <th className="num">Equal-bilateral ±</th>
                    <th className="num">Share of RSS variance</th>
                  </tr>
                </thead>
                <tbody>
                  {v.contributions.map((c, i) => (
                    <tr key={rows[i]?.id ?? i}>
                      <td>{c.name || `Dim ${i + 1}`}</td>
                      <td className="num">{fmt(c.halfTol, 4)}</td>
                      <td className="num">{fmtPct(c.varianceShare)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Formula>
            RSS assumes independent, normally distributed dimensions centred on their mean (asymmetric tolerances are shifted to equal-bilateral). Worst case is 100% guaranteed; RSS ≈ ±3σ if each tolerance is ±3σ.
          </Formula>
        </div>
      </Card>
    </div>
  )
}
