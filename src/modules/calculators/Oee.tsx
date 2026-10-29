import { Button, Card, Stat } from '../../components/ui'
import { fmt, fmtPct } from '../../lib/format'
import { usePersistentState } from '../../lib/storage'
import { OEE_BENCHMARKS, oee, oeeTone } from './lib'
import { Formula, InputError, NumField } from './parts'
import { DEFAULT_OEE, KEYS, oeeInputFromState, withDefaults, type OeeState } from './state'

const target = (m: keyof typeof OEE_BENCHMARKS) => `world class ≥ ${fmtPct(OEE_BENCHMARKS[m].target, OEE_BENCHMARKS[m].target === 0.999 ? 1 : 0)}`

export default function OeeCalculator() {
  const [stored, setState, reset] = usePersistentState<OeeState>(KEYS.oee, DEFAULT_OEE)
  const s = withDefaults(stored, DEFAULT_OEE)
  const set = (k: keyof OeeState) => (v: string) => setState((prev) => ({ ...withDefaults(prev, DEFAULT_OEE), [k]: v }))
  const r = oee(oeeInputFromState(s))
  const v = r.ok ? r.value : null

  return (
    <div className="grid grid-2">
      <Card title="OEE inputs" actions={<Button variant="ghost" onClick={reset}>Reset</Button>}>
        <div className="form-grid">
          <NumField label="Planned production time" suffix="min" min={0} value={s.plannedMin} onChange={set('plannedMin')} hint="Shift time minus planned breaks" />
          <NumField label="Downtime" suffix="min" min={0} value={s.downtimeMin} onChange={set('downtimeMin')} hint="Unplanned stops + changeovers" />
          <NumField label="Ideal cycle time" suffix="s/unit" min={0} value={s.idealCycleSec} onChange={set('idealCycleSec')} />
          <NumField label="Total count" suffix="units" min={0} step="1" value={s.totalCount} onChange={set('totalCount')} />
          <NumField label="Good count" suffix="units" min={0} step="1" value={s.goodCount} onChange={set('goodCount')} hint="First-pass good parts" />
        </div>
      </Card>

      <Card title="OEE results">
        <div className="stack">
          {!r.ok && <InputError>{r.error}</InputError>}
          {v?.performanceDataError && (
            <div className="callout warn" role="alert">
              Data error: performance is {fmtPct(v.performanceRaw)} (&gt; 100%). The ideal cycle time is too long or the counts are wrong. Performance is clamped to 100% below.
            </div>
          )}
          <div className="grid grid-2">
            <Stat label="Availability" value={fmtPct(v?.availability)} tone={v ? oeeTone('availability', v.availability) : 'neutral'} hint={`(planned − downtime) ÷ planned · ${target('availability')}`} />
            <Stat label="Performance" value={fmtPct(v?.performance)} tone={v ? (v.performanceDataError ? 'warn' : oeeTone('performance', v.performance)) : 'neutral'} hint={`ideal CT × total ÷ run time · ${target('performance')}`} />
            <Stat label="Quality" value={fmtPct(v?.quality)} tone={v ? oeeTone('quality', v.quality) : 'neutral'} hint={`good ÷ total · ${target('quality')}`} />
            <Stat label="OEE" value={fmtPct(v?.oee)} tone={v ? oeeTone('oee', v.oee) : 'neutral'} hint={`A × P × Q · ${target('oee')}`} />
          </div>
          <Formula>
            Run time {fmt(v?.runTimeMin, 1)} min. Equivalent check: OEE = good × ideal CT ÷ planned time (when performance ≤ 100%).
          </Formula>
        </div>
      </Card>
    </div>
  )
}
