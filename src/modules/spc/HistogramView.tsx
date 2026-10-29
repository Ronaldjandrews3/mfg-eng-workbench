import { fmt } from '../../lib/format'
import { fmtTick, labelRows, niceTicks } from './chartUtils'
import { minMax, type Histogram, type Spec } from './stats'

const W = 720
const H = 290
const M = { top: 30, right: 16, bottom: 36, left: 44 }
const LABEL_ROW = 14
/** Rough width of an 11px label: enough to detect collisions between reference-line labels. */
const labelWidth = (s: string) => s.length * 6.4 + 6

interface Props {
  hist: Histogram
  spec: Spec
  mean: number | null
  digits: number
  unit: string
}

/** Histogram drawn as plain SVG so spec lines can sit at exact x positions. All numbers come from stats.histogram(). */
export function HistogramView({ hist, spec, mean, digits, unit }: Props) {
  const total = hist.bins.reduce((s, b) => s + b.count, 0)
  const peak = Math.max(1, minMax([...hist.bins.map((b) => b.count), ...hist.curve.map((p) => p.y)])?.max ?? 0)
  const yNice = niceTicks(0, peak, 4, { integer: true })
  const yTicks = yNice.ticks
  const yMax = yTicks[yTicks.length - 1] || 1
  const span = hist.domainMax - hist.domainMin || 1
  const sx = (x: number) => M.left + ((x - hist.domainMin) / span) * (W - M.left - M.right)
  const sy = (y: number) => H - M.bottom - (y / yMax) * (H - M.top - M.bottom)
  // Round x ticks (e.g. 24.96, 24.98 …) inside the domain, labelled with the step's precision.
  const xNice = niceTicks(hist.domainMin, hist.domainMax, 6)
  const ticks = xNice.ticks.filter((t) => t >= hist.domainMin - 1e-12 && t <= hist.domainMax + 1e-12)
  const refs: { x: number; label: string; color: string; dash?: string }[] = []
  if (spec.lsl !== null) refs.push({ x: spec.lsl, label: `LSL ${fmt(spec.lsl, digits)}`, color: 'var(--bad)', dash: '6 3' })
  if (spec.usl !== null) refs.push({ x: spec.usl, label: `USL ${fmt(spec.usl, digits)}`, color: 'var(--bad)', dash: '6 3' })
  if (spec.target !== null) refs.push({ x: spec.target, label: 'Target', color: 'var(--good)', dash: '2 3' })
  if (mean !== null) refs.push({ x: mean, label: 'Mean', color: 'var(--chart-4)' })
  // Stack labels of nearby lines (e.g. Target and Mean) in separate rows instead of drawing them on top of each other.
  // Label centres are kept inside the plot so edge labels (LSL/USL) are never clipped.
  const labelXs = refs.map((r) => Math.min(W - M.right - labelWidth(r.label) / 2, Math.max(M.left + labelWidth(r.label) / 2, sx(r.x))))
  const rows = labelRows(refs.map((r, i) => ({ x: labelXs[i], width: labelWidth(r.label) })))

  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Histogram of ${total} values${unit ? ` in ${unit}` : ''} with specification limits`} style={{ display: 'block', maxHeight: 320 }}>
        {yTicks.map((t) => (
          <g key={`y${t}`}>
            <line x1={M.left} x2={W - M.right} y1={sy(t)} y2={sy(t)} stroke="var(--border)" strokeDasharray="3 3" />
            <text x={M.left - 6} y={sy(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">
              {t}
            </text>
          </g>
        ))}
        {hist.bins.map((b, i) => (
          <rect key={i} x={sx(b.x0) + 0.5} y={sy(b.count)} width={Math.max(0, sx(b.x1) - sx(b.x0) - 1)} height={Math.max(0, sy(0) - sy(b.count))} fill="var(--chart-1)" opacity={0.55}>
            <title>{`${fmt(b.x0, digits)} – ${fmt(b.x1, digits)}: ${b.count}`}</title>
          </rect>
        ))}
        {hist.curve.length > 1 && (
          <polyline fill="none" stroke="var(--chart-2)" strokeWidth={2} points={hist.curve.map((p) => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ')} />
        )}
        {refs.map((r, i) => (
          <g key={r.label} data-label-row={rows[i]}>
            <line x1={sx(r.x)} x2={sx(r.x)} y1={M.top - 6} y2={H - M.bottom} stroke={r.color} strokeWidth={1.5} strokeDasharray={r.dash} />
            <text
              x={labelXs[i]}
              y={rows[i] === 0 ? M.top - 10 : M.top + 4 + rows[i] * LABEL_ROW}
              textAnchor="middle"
              fontSize="11"
              fill={r.color}
              stroke="var(--surface)"
              strokeWidth={3}
              paintOrder="stroke"
            >
              {r.label}
            </text>
          </g>
        ))}
        <line x1={M.left} x2={W - M.right} y1={sy(0)} y2={sy(0)} stroke="var(--muted)" />
        {ticks.map((t, i) => (
          <text key={`x${i}`} x={sx(t)} y={H - M.bottom + 16} textAnchor="middle" fontSize="11" fill="var(--muted)">
            {fmtTick(t, xNice.decimals)}
          </text>
        ))}
      </svg>
      <figcaption className="muted" style={{ fontSize: '0.85rem' }}>
        {hist.bins.length} bins of width {fmt(hist.binWidth, digits)}
        {unit ? ` ${unit}` : ''}. Bars: observed counts. Curve: normal fit using overall σ.
      </figcaption>
    </figure>
  )
}
