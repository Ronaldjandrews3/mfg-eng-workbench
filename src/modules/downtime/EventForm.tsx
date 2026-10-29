import { useState, type FormEvent } from 'react'
import { Button, Field, SelectField, TextAreaField } from '../../components/ui'
import { fmt } from '../../lib/format'
import { CATEGORIES, durationMinutes, parseLocalInput, validateDraft, type DowntimeEvent, type DraftErrors, type EventDraft } from './analysis'

interface Props {
  initial: EventDraft
  editing: boolean
  machines: string[]
  lines: string[]
  onSave: (value: Omit<DowntimeEvent, 'id'>) => void
  onCancel: () => void
}

export function EventForm({ initial, editing, machines, lines, onSave, onCancel }: Props) {
  const [draft, setDraft] = useState<EventDraft>(initial)
  const [errors, setErrors] = useState<DraftErrors>({})

  const set = <K extends keyof EventDraft>(k: K, v: EventDraft[K]) => setDraft((d) => ({ ...d, [k]: v }))

  const submit = (ev: FormEvent) => {
    ev.preventDefault()
    const res = validateDraft(draft)
    setErrors(res.errors)
    if (res.value) {
      onSave(res.value)
      if (!editing) setDraft((d) => ({ ...initial, line: d.line, machine: d.machine, reportedBy: d.reportedBy }))
    }
  }

  const s = parseLocalInput(draft.start)
  const e = parseLocalInput(draft.end)
  const previewMin = draft.endMode === 'end' && s && e ? durationMinutes(s.toISOString(), e.toISOString()) : NaN
  const errorList = Object.values(errors)

  return (
    <form onSubmit={submit} noValidate aria-label={editing ? 'Edit downtime event' : 'Log downtime event'} className="stack" style={{ gap: 12 }}>
      <div className="form-grid">
        <Field label="Machine" value={draft.machine} onChange={(x) => set('machine', x.target.value)} list="dt-machine-list" aria-invalid={!!errors.machine} placeholder="e.g. Press 1" />
        <Field label="Line" value={draft.line} onChange={(x) => set('line', x.target.value)} list="dt-line-list" aria-invalid={!!errors.line} placeholder="e.g. Line 1" />
        <SelectField label="Category" value={draft.category} onChange={(x) => set('category', x.target.value)} options={CATEGORIES} />
        <SelectField
          label="Type"
          value={draft.planned ? 'planned' : 'unplanned'}
          onChange={(x) => set('planned', x.target.value === 'planned')}
          options={[
            { value: 'unplanned', label: 'Unplanned' },
            { value: 'planned', label: 'Planned' },
          ]}
        />
        <Field label="Start" type="datetime-local" value={draft.start} onChange={(x) => set('start', x.target.value)} aria-invalid={!!errors.start} />
        <SelectField
          label="End by"
          value={draft.endMode}
          onChange={(x) => set('endMode', x.target.value as EventDraft['endMode'])}
          options={[
            { value: 'end', label: 'End date-time' },
            { value: 'duration', label: 'Duration (minutes)' },
          ]}
        />
        {draft.endMode === 'end' ? (
          <Field
            label="End"
            type="datetime-local"
            value={draft.end}
            onChange={(x) => set('end', x.target.value)}
            aria-invalid={!!errors.end}
            hint={previewMin > 0 ? `${fmt(previewMin, 0)} min` : undefined}
          />
        ) : (
          <Field label="Duration" type="number" min={1} step="any" suffix="min" value={draft.duration} onChange={(x) => set('duration', x.target.value)} aria-invalid={!!errors.duration} />
        )}
        <Field label="Reported by" value={draft.reportedBy} onChange={(x) => set('reportedBy', x.target.value)} />
      </div>
      <TextAreaField label="Reason / description" value={draft.reason} onChange={(x) => set('reason', x.target.value)} rows={2} />
      <datalist id="dt-machine-list">
        {machines.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      <datalist id="dt-line-list">
        {lines.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
      {errorList.length > 0 && (
        <div className="callout bad" role="alert">
          {errorList.map((m) => (
            <div key={m}>{m}</div>
          ))}
        </div>
      )}
      <div className="row">
        <Button type="submit" variant="primary">
          {editing ? 'Save changes' : 'Add event'}
        </Button>
        {editing && <Button onClick={onCancel}>Cancel edit</Button>}
      </div>
    </form>
  )
}
