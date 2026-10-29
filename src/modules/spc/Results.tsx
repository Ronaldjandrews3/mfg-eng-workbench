import { useState } from 'react'
import { Badge, Button, Card, EmptyState, Stat, Tabs } from '../../components/ui'
import { downloadCsv } from '../../lib/csv'
import { fmt } from '../../lib/format'
import { ControlChartView } from './ControlChartView'
import { HistogramView } from './HistogramView'
import type { SpcDataset } from './model'
import { cpkTone, displayDigits, fmtIndex, subgroupRows, type Analysis, type Capability } from './stats'

type TabId = 'charts' | 'rules' | 'histogram' | 'table'
const TABS: { id: TabId; label: string }[] = [
  { id: 'charts', label: 'Control charts' },
  { id: 'rules', label: 'Run rules' },
  { id: 'histogram', label: 'Histogram' },
  { id: 'table', label: 'Subgroup table' },
]

function fmtPpm(ppm: number | null): string {
  if (ppm === null) return '—'
  return ppm < 1 && ppm > 0 ? '< 1' : fmt(ppm, 0)
}

function CapabilityPanel({ cap, unit, digits }: { cap: Capability; unit: string; digits: number }) {
  const tone = cpkTone(cap.cpk)
  const verdict = tone === 'good' ? 'Capable (Cpk ≥ 1.33)' : tone === 'warn' ? 'Marginal (1.00 ≤ Cpk < 1.33)' : tone === 'bad' ? 'Not capable (Cpk < 1.00)' : 'Cpk not available'
  return (
    <Card title="Capability" actions={<Badge tone={tone}>{verdict}</Badge>}>
      <div className="grid spc-stat-grid">
        <Stat label="Cpk" value={fmtIndex(cap.cpk)} tone={tone} hint={`CPL ${fmtIndex(cap.cpl)} · CPU ${fmtIndex(cap.cpu)}`} />
        <Stat label="Cp" value={fmtIndex(cap.cp)} hint={cap.cp === null ? 'Needs both LSL and USL' : 'Within σ'} />
        <Stat label="Ppk" value={fmtIndex(cap.ppk)} tone={cpkTone(cap.ppk)} hint={`PPL ${fmtIndex(cap.ppl)} · PPU ${fmtIndex(cap.ppu)}`} />
        <Stat label="Pp" value={fmtIndex(cap.pp)} hint={cap.pp === null ? 'Needs both LSL and USL' : 'Overall σ'} />
        <Stat label="Mean" value={fmt(cap.mean, digits)} unit={unit} hint={`${cap.count} values`} />
        <Stat label="σ within" value={fmt(cap.sigmaWithin, digits + 1)} unit={unit} hint="R̄/d2 or MR̄/1.128" />
        <Stat label="σ overall" value={fmt(cap.sigmaOverall, digits + 1)} unit={unit} hint="Sample std dev (n − 1)" />
        <Stat
          label="Expected PPM out of spec"
          value={fmtPpm(cap.ppmOverall)}
          tone={cap.ppmOverall === null ? 'neutral' : cap.ppmOverall > 2700 ? 'bad' : cap.ppmOverall > 63 ? 'warn' : 'good'}
          hint={`Within σ: ${fmtPpm(cap.ppmWithin)} · Observed: ${fmtPpm(cap.ppmObserved)}`}
        />
      </div>
    </Card>
  )
}

export function Results({ dataset, analysis }: { dataset: SpcDataset; analysis: Analysis }) {
  const [tab, setTab] = useState<TabId>('charts')
  const { chart, capability: cap } = analysis
  const digits = displayDigits(analysis.values)
  const unit = dataset.unit

  if (!chart) {
    return (
      <>
        {cap && <CapabilityPanel cap={cap} unit={unit} digits={digits} />}
        <EmptyState>Not enough data for a control chart yet. Paste measurements above.</EmptyState>
      </>
    )
  }

  const isImr = chart.kind === 'i-mr'
  const pointWord = isImr ? 'Point' : 'Subgroup'
  const locationFlags = new Set(analysis.rules.flatMap((r) => r.indices))
  const dispersionFlags = new Set(analysis.dispersionOoc)
  const ooc = new Set(analysis.oocIndices)
  const rows = subgroupRows(chart)
  const columns = rows.length > 0 ? Object.keys(rows[0]) : []
  const exportCsv = () => downloadCsv(`${(dataset.name || 'spc').replace(/[^\w-]+/g, '_')}-subgroups.csv`, rows, columns)

  return (
    <>
      {cap ? <CapabilityPanel cap={cap} unit={unit} digits={digits} /> : <div className="callout warn">Capability needs a valid specification (see the message above).</div>}

      {ooc.size > 0 ? (
        <div className="callout bad">
          {ooc.size} {pointWord.toLowerCase()}
          {ooc.size === 1 ? '' : 's'} signal{ooc.size === 1 ? 's' : ''} special-cause variation — process is not in statistical control, so capability indices may be misleading.
        </div>
      ) : (
        <div className="callout good">No run-rule violations — process appears in statistical control.</div>
      )}

      <div>
        <Tabs tabs={TABS} active={tab} onChange={setTab} label="SPC views" />
        {tab === 'charts' && (
          <div className="stack">
            <ControlChartView
              title={isImr ? 'Individuals (I) chart' : `X̄ chart (subgroup means, n = ${chart.n})`}
              series={chart.location}
              flagged={locationFlags}
              digits={digits}
              unit={unit}
              xLabel={pointWord}
            />
            <ControlChartView
              title={isImr ? 'Moving range (MR) chart' : 'R chart (subgroup ranges)'}
              series={chart.dispersion}
              flagged={dispersionFlags}
              digits={digits}
              unit={unit}
              xLabel={pointWord}
            />
          </div>
        )}

        {tab === 'rules' && (
          <Card title={`Run rules on the ${isImr ? 'I' : 'X̄'} chart`}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Rule</th>
                    <th>Test</th>
                    <th>Status</th>
                    <th>{pointWord}s</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.rules.map((r) => (
                    <tr key={r.rule}>
                      <td>{r.rule}</td>
                      <td>{r.title}</td>
                      <td>{r.indices.length > 0 ? <Badge tone="bad">{r.indices.length} violation{r.indices.length === 1 ? '' : 's'}</Badge> : <Badge tone="good">OK</Badge>}</td>
                      <td>{r.indices.length > 0 ? r.indices.map((i) => i + 1).join(', ') : '—'}</td>
                    </tr>
                  ))}
                  <tr>
                    <td>{isImr ? 'MR' : 'R'}</td>
                    <td>{isImr ? 'Moving range' : 'Range'} beyond its control limits</td>
                    <td>{analysis.dispersionOoc.length > 0 ? <Badge tone="bad">{analysis.dispersionOoc.length} violation{analysis.dispersionOoc.length === 1 ? '' : 's'}</Badge> : <Badge tone="good">OK</Badge>}</td>
                    <td>{analysis.dispersionOoc.length > 0 ? analysis.dispersionOoc.map((i) => i + 1).join(', ') : '—'}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="muted" style={{ marginBottom: 0, fontSize: '0.85rem' }}>
              σ for zone rules = {isImr ? 'MR̄/1.128' : 'A2·R̄/3'} = {fmt(chart.location.sigma, digits + 1)} {unit}. The flagged point is the one that completes the pattern.
            </p>
          </Card>
        )}

        {tab === 'histogram' && (
          <Card title="Distribution">
            {analysis.histogram ? (
              <HistogramView hist={analysis.histogram} spec={analysis.specCheck.spec} mean={cap?.mean ?? null} digits={digits} unit={unit} />
            ) : (
              <EmptyState>No data.</EmptyState>
            )}
          </Card>
        )}

        {tab === 'table' && (
          <Card title={isImr ? 'Individual values' : 'Subgroups'} actions={<Button onClick={exportCsv}>Export CSV</Button>}>
            <div className="table-wrap" style={{ maxHeight: 480, overflowY: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    {columns.map((c) => (
                      <th key={c} className={c === columns[0] ? undefined : 'num'}>
                        {c}
                      </th>
                    ))}
                    <th>Signal</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={i} style={ooc.has(i) ? { background: 'var(--bad-bg)' } : undefined}>
                      {columns.map((c) => (
                        <td key={c} className={c === columns[0] ? undefined : 'num'}>
                          {typeof row[c] === 'number' && c !== columns[0] ? fmt(row[c] as number, c === 'Mean' ? digits + 1 : digits) : row[c] === '' ? '—' : row[c]}
                        </td>
                      ))}
                      <td>{ooc.has(i) ? <Badge tone="bad">Out of control</Badge> : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </>
  )
}
