import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '../../components/ui'
import { fmt } from '../../lib/format'
import { fmtTick, niceTicks } from './chartUtils'
import { minMax, type ChartSeries } from './stats'

interface Props {
  title: string
  series: ChartSeries
  /** 0-based indices to highlight as out of control. */
  flagged: ReadonlySet<number>
  digits: number
  unit: string
  xLabel: string
}

interface DotProps {
  cx?: number
  cy?: number
  index?: number
  payload?: { ooc: boolean }
}

function renderDot(props: DotProps) {
  const { cx, cy, index, payload } = props
  if (cx === undefined || cy === undefined || !Number.isFinite(cx) || !Number.isFinite(cy)) return <g key={`d${index}`} />
  const ooc = payload?.ooc ?? false
  return <circle key={`d${index}`} cx={cx} cy={cy} r={ooc ? 5 : 3} fill={ooc ? 'var(--bad)' : 'var(--chart-1)'} stroke={ooc ? 'var(--bad)' : 'none'} />
}

export function ControlChartView({ title, series, flagged, digits, unit, xLabel }: Props) {
  const data = series.values.map((v, i) => ({ i: i + 1, v, ooc: flagged.has(i) }))
  // Loop-based min/max: spreading a large series into Math.min/max overflows the call stack.
  const ys = [series.ucl, series.lcl, series.cl, ...series.values.filter((v): v is number => v !== null)]
  const { min: lo, max: hi } = minMax(ys) as { min: number; max: number }
  const pad = hi > lo ? (hi - lo) * 0.08 : Math.abs(hi) * 0.01 || 1
  // Round ticks (25.00, 25.01 …) instead of Recharts' raw domain ends; never dip below 0 when nothing is negative.
  const axis = niceTicks(lo >= 0 ? Math.max(0, lo - pad) : lo - pad, hi + pad, 5)
  const flaggedList = [...flagged].sort((a, b) => a - b)

  return (
    <Card title={title}>
      <div className="chart-box" style={{ height: 260 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 90, bottom: 4, left: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="i" tick={{ fill: 'var(--muted)', fontSize: 12 }} stroke="var(--border)" />
            <YAxis
              domain={[axis.ticks[0], axis.ticks[axis.ticks.length - 1]]}
              ticks={axis.ticks}
              interval={0}
              tickFormatter={(v: number) => fmtTick(v, axis.decimals)}
              width={72} tick={{ fill: 'var(--muted)', fontSize: 12 }} stroke="var(--border)" />
            <Tooltip
              formatter={(v: number) => [`${fmt(v, digits)} ${unit}`, series.label]}
              labelFormatter={(l) => `${xLabel} ${l}`}
              contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }}
            />
            <ReferenceLine y={series.ucl} stroke="var(--bad)" strokeDasharray="6 3" label={{ value: `UCL ${fmt(series.ucl, digits)}`, position: 'right', fill: 'var(--bad)', fontSize: 11 }} />
            <ReferenceLine y={series.cl} stroke="var(--good)" label={{ value: `CL ${fmt(series.cl, digits)}`, position: 'right', fill: 'var(--good)', fontSize: 11 }} />
            <ReferenceLine y={series.lcl} stroke="var(--bad)" strokeDasharray="6 3" label={{ value: `LCL ${fmt(series.lcl, digits)}`, position: 'right', fill: 'var(--bad)', fontSize: 11 }} />
            <Line type="linear" dataKey="v" stroke="var(--chart-1)" strokeWidth={1.5} dot={renderDot} activeDot={{ r: 5 }} isAnimationActive={false} connectNulls={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="muted" style={{ margin: '8px 0 0', fontSize: '0.85rem' }}>
        UCL {fmt(series.ucl, digits)} · CL {fmt(series.cl, digits)} · LCL {fmt(series.lcl, digits)}
        {unit ? ` ${unit}` : ''}
        {flaggedList.length > 0 ? ` · Out of control: ${xLabel.toLowerCase()} ${flaggedList.map((i) => i + 1).join(', ')}` : ' · No points out of control'}
      </p>
    </Card>
  )
}
