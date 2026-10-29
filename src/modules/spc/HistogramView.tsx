import { fmt } from '../../lib/format'
import type { Histogram, Spec } from './stats'

const W = 720
const H = 280
const M = { top: 24, right: 16, bottom: 36, left: 44 }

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
  const yMax = Math.max(1, ...hist.bins.map((b) => b.count), ...hist.curve.map((p) => p.y)) * 1.1
  const span = hist.domainMax - hist.domainMin || 1
  const sx = (x: number) => M.left + ((x - hist.domainMin) / span) * (W - M.left - M.right)
  const sy = (y: number) => H - M.bottom - (y / yMax) * (H - M.top - M.bottom)
  const ticks = Array.from({ length: 5 }, (_, i) => hist.domainMin + (span * i) / 4)
  const yTicks = [...new Set(Array.from({ length: 4 }, (_, i) => Math.round((yMax / 1.1) * (i / 3))))]
  const refs: { x: number; label: string; color: string; dash?: string }[] = []
  if (spec.lsl !== null) refs.push({ x: spec.lsl, label: `LSL ${fmt(spec.lsl, digits)}`, color: 'var(--bad)', dash: '6 3' })
  if (spec.usl !== null) refs.push({ x: spec.usl, label: `USL ${fmt(spec.usl, digits)}`, color: 'var(--bad)', dash: '6 3' })
  if (spec.target !== null) refs.push({ x: spec.target, label: 'Target', color: 'var(--good)', dash: '2 3' })
  const specCount = refs.filter((r) => r.label.startsWith('LSL') || r.label.startsWith('USL')).length
  if (mean !== null) refs.push({ x: mean, label: 'Mean', color: 'var(--chart-4)' })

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
          <g key={r.label}>
            <line x1={sx(r.x)} x2={sx(r.x)} y1={M.top - 6} y2={H - M.bottom} stroke={r.color} strokeWidth={1.5} strokeDasharray={r.dash} />
            <text x={sx(r.x)} y={i < specCount ? M.top - 10 : M.top + 8 + (i - specCount) * 14} textAnchor="middle" fontSize="11" fill={r.color}>
              {r.label}
            </text>
          </g>
        ))}
        <line x1={M.left} x2={W - M.right} y1={sy(0)} y2={sy(0)} stroke="var(--muted)" />
        {ticks.map((t, i) => (
          <text key={`x${i}`} x={sx(t)} y={H - M.bottom + 16} textAnchor="middle" fontSize="11" fill="var(--muted)">
            {fmt(t, digits)}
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
