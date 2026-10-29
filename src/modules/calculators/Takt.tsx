import { Button, Card, Stat } from '../../components/ui'
import { fmt } from '../../lib/format'
import { usePersistentState } from '../../lib/storage'
import { taktTime } from './lib'
import { Formula, InputError, NumField } from './parts'
import { DEFAULT_TAKT, KEYS, taktInputFromState, withDefaults, type TaktState } from './state'

export default function TaktCalculator() {
  const [stored, setState, reset] = usePersistentState<TaktState>(KEYS.takt, DEFAULT_TAKT)
  const s = withDefaults(stored, DEFAULT_TAKT)
  const set = (k: keyof TaktState) => (v: string) => setState((prev) => ({ ...withDefaults(prev, DEFAULT_TAKT), [k]: v }))
  const r = taktTime(taktInputFromState(s))
  const v = r.ok ? r.value : null
  const line = v?.line ?? null

  return (
    <div className="grid grid-2">
      <Card title="Takt inputs" actions={<Button variant="ghost" onClick={reset}>Reset</Button>}>
        <div className="form-grid">
          <NumField label="Shift length" suffix="min" min={0} value={s.shiftMinutes} onChange={set('shiftMinutes')} />
          <NumField label="Breaks per shift" suffix="min" min={0} value={s.breakMinutes} onChange={set('breakMinutes')} hint="Planned breaks, lunch, meetings" />
          <NumField label="Shifts per day" min={0} value={s.shiftsPerDay} onChange={set('shiftsPerDay')} />
          <NumField label="Customer demand" suffix="units/day" min={0} value={s.demandPerDay} onChange={set('demandPerDay')} />
          <NumField label="Total work content" suffix="s/unit" min={0} value={s.workContentSec} onChange={set('workContentSec')} hint="Sum of cycle times; optional" />
          <NumField label="Stations available" min={1} step="1" value={s.stationsAvailable} onChange={set('stationsAvailable')} hint="Optional" />
        </div>
      </Card>

      <Card title="Takt results">
        <div className="stack">
          {!r.ok && <InputError>{r.error}</InputError>}
          <div className="grid grid-2">
            <Stat label="Takt time" value={fmt(v?.taktSec, 1)} unit="s/unit" tone="info" hint="(shift − breaks) × shifts × 60 ÷ demand" />
            <Stat label="Required output" value={fmt(v?.requiredPerHour, 1)} unit="units/h" hint="3600 ÷ takt" />
            <Stat label="Available time" value={fmt(v ? v.availableSecPerDay / 60 : null, 0)} unit="min/day" hint="(shift − breaks) × shifts" />
            <Stat
              label="Required stations"
              value={line ? String(line.requiredStations) : '—'}
              tone={line?.canMeetDemand === false ? 'bad' : 'neutral'}
              hint="⌈work content ÷ takt⌉"
            />
          </div>
          {line && line.canMeetDemand !== null && (
            <div className={`callout ${line.canMeetDemand ? 'good' : 'bad'}`} role="status">
              {line.canMeetDemand
                ? `Line can meet demand: ${line.stationsAvailable} station(s) give about ${fmt(line.capacityPerDay, 0)} units/day.`
                : `Line cannot meet demand: ${line.stationsAvailable} station(s) give only ${fmt(line.capacityPerDay, 0)} units/day — need ${line.requiredStations}.`}
            </div>
          )}
          <Formula>Capacity/day = available s/day × stations ÷ work content (assumes a perfectly balanced line).</Formula>
        </div>
      </Card>
    </div>
  )
}
