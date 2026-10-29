import { useId } from 'react'
import { fishboneLayout, type Fishbone } from './logic'

const CAUSE_LINE_H = 13

/** Inline SVG Ishikawa diagram. Colours come from CSS classes in quality.css (theme vars). */
export default function FishboneDiagram({ fishbone }: { fishbone: Fishbone }) {
  const L = fishboneLayout(fishbone)
  // useId output contains characters that are not safe inside url(#…) references.
  const base = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const titleId = `fb-${base}-title`
  const descId = `fb-${base}-desc`
  const likely = fishbone.causes.filter((c) => c.likely).map((c) => c.text)
  return (
    <svg className="q-fishbone" viewBox={`0 0 ${L.width} ${L.height}`} role="img" aria-labelledby={`${titleId} ${descId}`} preserveAspectRatio="xMidYMid meet">
      <title id={titleId}>Fishbone diagram: {fishbone.effect || 'Effect'}</title>
      <desc id={descId}>
        {fishbone.causes.length} causes across six categories.
        {likely.length > 0 && ` Likely root causes: ${likely.join('; ')}.`} The full list follows the diagram.
      </desc>
      <defs>
        <marker id={`${titleId}-arrow`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" className="q-fb-arrow" />
        </marker>
      </defs>
      <line x1={L.spine.x1} y1={L.spine.y1} x2={L.spine.x2} y2={L.spine.y2} className="q-fb-spine" markerEnd={`url(#${titleId}-arrow)`} />
      <rect x={L.head.x} y={L.head.y} width={L.head.w} height={L.head.h} rx={8} className="q-fb-head" />
      <text className="q-fb-head-text" x={L.head.x + L.head.w / 2} y={L.head.y + L.head.h / 2 - ((L.head.lines.length - 1) * 16) / 2} textAnchor="middle" dominantBaseline="middle">
        {L.head.lines.map((line, i) => (
          <tspan key={i} x={L.head.x + L.head.w / 2} dy={i === 0 ? 0 : 16}>
            {line}
          </tspan>
        ))}
      </text>
      {L.bones.map((b) => (
        <g key={b.category}>
          <line x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} className="q-fb-bone" />
          <text x={b.labelX} y={b.labelY} textAnchor="middle" className="q-fb-label">
            {b.label}
          </text>
          {b.causes.map((c) => (
            <g key={c.id} className={c.likely ? 'q-fb-cause likely' : 'q-fb-cause'}>
              <title>{c.full}</title>
              <line x1={c.x - 12} y1={c.y} x2={c.x} y2={c.y} className="q-fb-tick" />
              <text x={c.x - 15} y={c.y} textAnchor="end" dominantBaseline="middle">
                {c.lines.map((line, i) => (
                  <tspan key={i} x={c.x - 15} dy={i === 0 ? -((c.lines.length - 1) * CAUSE_LINE_H) / 2 : CAUSE_LINE_H}>
                    {c.likely && i === 0 ? `★ ${line}` : line}
                  </tspan>
                ))}
              </text>
            </g>
          ))}
          {b.more > 0 && (
            <text x={b.x2 - 6} y={b.y1 < b.y2 ? b.y2 - 8 : b.y2 + 16} textAnchor="end" className="q-fb-more">
              +{b.more} more
            </text>
          )}
        </g>
      ))}
    </svg>
  )
}
