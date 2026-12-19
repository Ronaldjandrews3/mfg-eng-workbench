import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, Card, Field, PageHeader, SelectField, Stat, Tabs } from '../../components/ui'
import { downloadCsv } from '../../lib/csv'
import { fmt, fmtPct } from '../../lib/format'
import { readStored, uid, usePersistentState, writeStored } from '../../lib/storage'
import {
  addDays,
  CATEGORIES,
  dailyTrend,
  dayKey,
  EMPTY_DRAFT,
  eventToDraft,
  eventsToCsvRows,
  filterEvents,
  overlapMinutes,
  paretoBy,
  rangeDays,
  rangeFromDays,
  reliability,
  sanitizeEvents,
  sanitizeOee,
  sortByStart,
  uniqueSorted,
  type DowntimeEvent,
  type EventFilters,
  type OeeRecord,
  type ParetoDimension,
} from './analysis'
import { ParetoPanel, ReliabilityPanel, TrendPanel } from './AnalysisPanels'
import { EventForm } from './EventForm'
import { EventTable } from './EventTable'
import { OeePanel } from './OeePanel'
import { RecoveryPanel } from './RecoveryPanel'
import { seedEvents, seedOee } from './seed'
import { EVENTS_KEY, OEE_KEY, SEEDED_KEY } from './summary'
import './downtime.css'

const VIEWS = [
  { id: 'log', label: 'Event log' },
  { id: 'pareto', label: 'Pareto & reliability' },
  { id: 'recovery', label: 'Recovery planner' },
  { id: 'trend', label: 'Daily trend' },
  { id: 'oee', label: 'Shift OEE' },
] as const
type TabId = (typeof VIEWS)[number]['id']

export default function DowntimePage() {
  const [now] = useState(() => new Date())
  // Seed demo data once per browser: only when nothing has ever been seeded.
  const [initial] = useState(() =>
    readStored(SEEDED_KEY, false) ? { events: [] as DowntimeEvent[], oee: [] as OeeRecord[] } : { events: seedEvents(now, uid), oee: seedOee(now, uid) },
  )
  const [rawEvents, setRawEvents] = usePersistentState<unknown>(EVENTS_KEY, initial.events)
  const [rawOee, setRawOee] = usePersistentState<unknown>(OEE_KEY, initial.oee)
  const [hoursPerDay, setHoursPerDay] = usePersistentState<number>('downtime.hoursPerDay', 16)
  useEffect(() => writeStored(SEEDED_KEY, true), [])

  const events = useMemo(() => sanitizeEvents(rawEvents), [rawEvents])
  const oee = useMemo(() => sanitizeOee(rawOee), [rawOee])

  const [params, setParams] = useSearchParams()
  // Only the planner is linkable. Other tabs still open the event log on reload.
  const [localTab, setLocalTab] = useState<Exclude<TabId, 'recovery'>>('log')
  const tab = params.get('view') === 'recovery' ? 'recovery' : localTab
  const setTab = (id: TabId) => {
    if (id !== 'recovery') setLocalTab(id)
    if (id !== 'recovery' && tab !== 'recovery') return
    const next = new URLSearchParams(params)
    if (id === 'recovery') next.set('view', 'recovery')
    else next.delete('view')
    setParams(next, { replace: true })
  }
  const [from, setFrom] = useState(() => dayKey(addDays(now, -13)))
  const [to, setTo] = useState(() => dayKey(now))
  const [filters, setFilters] = useState<EventFilters>({ line: '', machine: '', category: '' })
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [dimension, setDimension] = useState<ParetoDimension>('category')
  const [editing, setEditing] = useState<DowntimeEvent | null>(null)

  const range = useMemo(() => rangeFromDays(from, to), [from, to])
  const filtered = useMemo(() => (range ? filterEvents(events, filters, range) : []), [events, filters, range])
  const sorted = useMemo(() => sortByStart(filtered, sortDir), [filtered, sortDir])
  const paretoItems = range ? paretoBy(filtered, range, dimension) : []
  const topCategory = range ? paretoBy(filtered, range, 'category')[0] : undefined
  const reliabilityRows = range ? reliability(filtered, range, hoursPerDay) : []
  const buckets = tab === 'trend' && range ? dailyTrend(filtered, range) : []
  const totalMin = range ? filtered.reduce((s, e) => s + overlapMinutes(e, range), 0) : 0
  const unplannedMin = range ? filtered.filter((e) => !e.planned).reduce((s, e) => s + overlapMinutes(e, range), 0) : 0

  const lines = uniqueSorted(events.map((e) => e.line))
  const machines = uniqueSorted(events.filter((e) => !filters.line || e.line === filters.line).map((e) => e.machine))
  const hasDemo = events.some((e) => e.demo) || oee.some((r) => r.demo)

  const saveEvent = (value: Omit<DowntimeEvent, 'id'>) => {
    if (editing) {
      setRawEvents(events.map((e) => (e.id === editing.id ? { ...value, id: e.id } : e)))
      setEditing(null)
    } else {
      setRawEvents([...events, { ...value, id: uid() }])
    }
  }

  const deleteEvent = (ev: DowntimeEvent) => {
    if (!window.confirm(`Delete the ${ev.category} event on ${ev.machine}?`)) return
    setRawEvents(events.filter((e) => e.id !== ev.id))
    if (editing?.id === ev.id) setEditing(null)
  }

  const clearDemo = () => {
    if (!window.confirm('Remove all demo downtime events and OEE records? Your own entries are kept.')) return
    setRawEvents(events.filter((e) => !e.demo))
    setRawOee(oee.filter((r) => !r.demo))
    setEditing(null)
  }

  const exportCsv = () => downloadCsv(`downtime-${from}_to_${to}.csv`, eventsToCsvRows(sorted))

  const filterPanel = (
    <Card
      title="Filters"
      actions={
        <Button
          variant="ghost"
          onClick={() => {
            setFilters({ line: '', machine: '', category: '' })
            setFrom(dayKey(addDays(now, -13)))
            setTo(dayKey(now))
          }}
        >
          Reset filters
        </Button>
      }
    >
      <div className="form-grid dt-form-grid">
        <Field label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Field label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <SelectField label="Filter line" value={filters.line} onChange={(e) => setFilters({ ...filters, line: e.target.value, machine: '' })} options={[{ value: '', label: 'All lines' }, ...lines]} />
        <SelectField label="Filter machine" value={filters.machine} onChange={(e) => setFilters({ ...filters, machine: e.target.value })} options={[{ value: '', label: 'All machines' }, ...machines]} />
        <SelectField label="Filter category" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })} options={[{ value: '', label: 'All categories' }, ...CATEGORIES]} />
      </div>
      {!range && (
        <div className="callout bad" role="alert" style={{ marginTop: 12 }}>
          Choose a valid date range (To must be on or after From).
        </div>
      )}
    </Card>
  )

  return (
    <div className="stack">
      <PageHeader
        title="Downtime & OEE"
        subtitle={tab === 'recovery' ? 'Test how shorter stops could affect lost production time.' : 'Log stoppages, find the vital few losses, and track MTBF, MTTR and shift OEE.'}
        actions={tab !== 'recovery' && (
          <>
            <Button onClick={exportCsv} disabled={sorted.length === 0}>
              Export CSV
            </Button>
            {hasDemo && (
              <Button variant="danger" onClick={clearDemo}>
                Clear demo data
              </Button>
            )}
          </>
        )}
      />

      <Tabs label="Downtime views" active={tab} onChange={setTab} tabs={VIEWS} />

      {tab === 'recovery' ? (
        <RecoveryPanel events={events} range={range} filters={filters}>
          <details className="dt-scope">
            <summary>Filters · {range ? `${from} to ${to}` : 'Invalid date range'} · {[filters.line || 'All lines', filters.machine, filters.category].filter(Boolean).join(' · ')}</summary>
            {filterPanel}
          </details>
        </RecoveryPanel>
      ) : (
        <>
          {filterPanel}
          <div className="grid grid-4">
            <Stat label="Downtime in range" value={fmt(totalMin, 0)} unit="min" hint={`${fmt(totalMin / 60, 1)} h`} />
            <Stat label="Unplanned" value={fmt(unplannedMin, 0)} unit="min" tone={unplannedMin > 0 ? 'bad' : 'good'} hint={totalMin > 0 ? `${fmtPct(unplannedMin / totalMin, 0)} of downtime` : undefined} />
            <Stat label="Events" value={filtered.length} hint={`${filtered.filter((e) => !e.planned).length} unplanned`} />
            <Stat label="Top loss" value={topCategory?.key ?? '—'} tone={topCategory ? 'warn' : 'neutral'} hint={topCategory ? `${fmt(topCategory.minutes, 0)} min` : undefined} />
          </div>
        </>
      )}

      {tab === 'log' && (
        <>
          <Card title={editing ? 'Edit downtime event' : 'Log downtime event'}>
            <EventForm
              key={editing?.id ?? 'new'}
              initial={editing ? eventToDraft(editing) : EMPTY_DRAFT}
              editing={!!editing}
              machines={uniqueSorted(events.map((e) => e.machine))}
              lines={lines}
              onSave={saveEvent}
              onCancel={() => setEditing(null)}
            />
          </Card>
          <Card title={`Event log (${sorted.length})`}>
            <EventTable events={sorted} sortDir={sortDir} onToggleSort={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))} onEdit={setEditing} onDelete={deleteEvent} editingId={editing?.id ?? null} />
          </Card>
        </>
      )}

      {tab === 'pareto' && (
        <div className="stack">
          <ParetoPanel items={paretoItems} dimension={dimension} onDimension={setDimension} />
          <ReliabilityPanel rows={reliabilityRows} hoursPerDay={hoursPerDay} onHoursPerDay={setHoursPerDay} days={range ? rangeDays(range) : 0} />
        </div>
      )}

      {tab === 'trend' && <TrendPanel buckets={buckets} />}

      {tab === 'oee' && (
        <OeePanel
          records={oee}
          events={events}
          lines={lines}
          today={dayKey(now)}
          onAdd={(r) => setRawOee([...oee, { ...r, id: uid() }])}
          onDelete={(r) => setRawOee(oee.filter((o) => o.id !== r.id))}
        />
      )}
    </div>
  )
}
