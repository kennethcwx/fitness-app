'use client'

import { useState } from 'react'

// One measure per chart, one y axis. Lines for continuous measures, bars for
// daily or weekly totals. Tap or hover shows the exact value.

export type ChartDatum = {
  date: string
  value: number | null
  target?: number | null // bars: a tick for that day's target
  low?: number | null // lines: per-point normal range (HRV baseline)
  high?: number | null
  dot?: number | null // lines: raw reading behind the average
}

type Props = {
  kind: 'line' | 'bar'
  data: ChartDatum[]
  label: string
  unit: string
  decimals?: number
  tone?: 'accent' | 'alt' | 'neutral'
  band?: [number, number] // fixed range, e.g. the weight band
  refLine?: number // e.g. 7 h of sleep
  overTarget?: boolean // bars above target turn orange
  zero?: boolean // bars and counts start at zero
  height?: number
  dateFormat?: 'day' | 'week' | 'month'
  compact?: boolean // small card: no axes, just the shape
}


function fmtDate(d: string, mode: 'day' | 'week' | 'month', axis = false) {
  const date = new Date(d + 'T00:00:00Z')
  if (mode === 'month') return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: axis ? 'short' : 'long', year: axis ? undefined : 'numeric' }).format(date)
  const s = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(date)
  return mode === 'week' && !axis ? `Week of ${s}` : s
}

function niceTicks(min: number, max: number, count = 3): number[] {
  const span = max - min || 1
  const raw = span / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const out: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000)
  return out
}

export function TrendChart({ kind, data, label, unit, decimals = 0, tone = 'accent', band, refLine, overTarget, zero, height = 150, dateFormat = 'day', compact }: Props) {
  const W = compact ? 160 : 340
  const PAD = compact ? { l: 2, r: 6, t: 6, b: 4 } : { l: 30, r: 40, t: 12, b: 22 }
  const [hover, setHover] = useState<number | null>(null)
  const H = height
  const n = data.length
  const vals = data.flatMap((d) => [d.value, d.dot, d.target, d.low, d.high]).filter((v): v is number => v != null)
  if (band) vals.push(...band)
  if (refLine != null) vals.push(refLine)
  if (!vals.length) return <p className="muted chart-empty">No data yet.</p>

  let lo = Math.min(...vals), hi = Math.max(...vals)
  if (zero || kind === 'bar') lo = 0
  const pad = (hi - lo) * 0.1 || 1
  if (!(zero || kind === 'bar')) lo -= pad
  hi += pad
  const ticks = niceTicks(lo, hi)
  lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks.at(-1)!)

  const plotW = W - PAD.l - PAD.r
  const plotH = H - PAD.t - PAD.b
  const slot = plotW / n
  const x = (i: number) => PAD.l + (kind === 'bar' ? slot * (i + 0.5) : n === 1 ? plotW / 2 : (i / (n - 1)) * plotW)
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * plotH
  const f = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: decimals, minimumFractionDigits: decimals })

  // Line path with gaps where values are missing.
  let path = ''
  let pen = false
  data.forEach((d, i) => {
    if (d.value == null) { pen = false; return }
    path += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d.value).toFixed(1)} `
    pen = true
  })
  // Normal-range area from per-point low/high.
  const rangePts = data.map((d, i) => (d.low != null && d.high != null ? { i, lo: d.low, hi: d.high } : null)).filter(Boolean) as { i: number; lo: number; hi: number }[]
  const rangePath = rangePts.length > 1
    ? `M${rangePts.map((p) => `${x(p.i).toFixed(1)} ${y(p.hi).toFixed(1)}`).join(' L')} L${[...rangePts].reverse().map((p) => `${x(p.i).toFixed(1)} ${y(p.lo).toFixed(1)}`).join(' L')} Z`
    : ''

  const lastIdx = data.map((d) => d.value).findLastIndex((v) => v != null)
  const barW = Math.max(2, Math.min(18, slot * 0.62))
  const xLabels = dateFormat === 'month' || n <= 2 ? data.map((_, i) => i) : [0, Math.floor((n - 1) / 2), n - 1]
  const h = hover != null ? data[hover] : null

  function onMove(e: React.PointerEvent<SVGRectElement>) {
    const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    const i = kind === 'bar' ? Math.floor((px - PAD.l) / slot) : Math.round(((px - PAD.l) / plotW) * (n - 1))
    setHover(Math.max(0, Math.min(n - 1, i)))
  }

  return (
    <figure className={`chart tone-${tone}`}>
      {/* A full-width track moved with transform (not left), so dragging along the chart stays on the GPU. */}
      <div className="chart-tip-pos" aria-hidden="true" style={{ transform: `translateX(${h ? (x(hover!) / W) * 100 : 0}%)` }}>
      <div className={`chart-tip${h ? ' on' : ''}`} style={{
        transform: `translate(${h && x(hover!) / W < 0.25 ? '-12%' : h && x(hover!) / W > 0.75 ? '-88%' : '-50%'}, -100%)`,
      }}>
        {h ? (
          <>
            <span className="chart-tip-date">{fmtDate(h.date, dateFormat)}</span>
            <span className="mono">{h.value != null ? `${f(h.value)} ${unit}` : h.dot != null ? `${f(h.dot)} ${unit}` : 'No data'}</span>
            {h.target != null ? <span className="chart-tip-sub">target {f(h.target)}</span> : null}
            {h.low != null && h.high != null ? <span className="chart-tip-sub">normal {f(h.low)}–{f(h.high)}</span> : null}
          </>
        ) : null}
      </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label}>
        {!compact && ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className="chart-grid" />
            <text x={PAD.l - 6} y={y(t) + 3} className="chart-axis" textAnchor="end">{f(t)}</text>
          </g>
        ))}
        {band ? <rect x={PAD.l} width={plotW} y={y(band[1])} height={y(band[0]) - y(band[1])} className="chart-band" /> : null}
        {rangePath ? <path d={rangePath} className="chart-band" /> : null}
        {refLine != null ? <line x1={PAD.l} x2={W - PAD.r} y1={y(refLine)} y2={y(refLine)} className="chart-ref" /> : null}

        {kind === 'bar' ? data.map((d, i) => {
          if (d.value == null || d.value <= 0) return null
          const over = overTarget && d.target != null && d.value > d.target * 1.05
          const top = y(d.value)
          const r = Math.min(3, barW / 2)
          const bx = x(i) - barW / 2
          const bh = Math.max(1, y(lo) - top)
          return (
            <path key={i} className={`chart-bar${over ? ' over' : ''}${hover === i ? ' hot' : ''}`}
              d={`M${bx} ${top + bh} V${top + r} Q${bx} ${top} ${bx + r} ${top} H${bx + barW - r} Q${bx + barW} ${top} ${bx + barW} ${top + r} V${top + bh} Z`} />
          )
        }) : null}
        {kind === 'bar' ? data.map((d, i) => (d.target != null ? <line key={`t${i}`} x1={x(i) - barW / 2 - 1} x2={x(i) + barW / 2 + 1} y1={y(d.target)} y2={y(d.target)} className="chart-target" /> : null)) : null}

        {kind === 'line' ? data.map((d, i) => (d.dot != null ? <circle key={`d${i}`} cx={x(i)} cy={y(d.dot)} r={2.2} className="chart-dot" /> : null)) : null}
        {kind === 'line' && path ? <path d={path} pathLength={1} className="chart-line" /> : null}
        {kind === 'line' && lastIdx >= 0 ? <circle cx={x(lastIdx)} cy={y(data[lastIdx].value!)} r={4} className="chart-end" /> : null}

        {lastIdx >= 0 && !compact ? (
          <text x={W - PAD.r + 6} y={(kind === 'line' ? y(data[lastIdx].value!) : y(data[lastIdx].value!)) + 4} className="chart-direct">{f(data[lastIdx].value!)}</text>
        ) : null}

        {!compact && xLabels.map((i) => (
          <text key={`x${i}`} x={x(i)} y={H - 6} className="chart-axis" textAnchor={i === 0 && kind === 'line' ? 'start' : i === n - 1 && kind === 'line' ? 'end' : 'middle'}>
            {fmtDate(data[i].date, dateFormat, true)}
          </text>
        ))}

        <line x1={0} x2={0} y1={PAD.t} y2={PAD.t + plotH} className={`chart-cross${hover != null ? ' on' : ''}`}
          style={{ transform: `translateX(${x(hover ?? Math.max(0, lastIdx))}px)` }} />
        <rect x={PAD.l} y={0} width={plotW} height={H} fill="transparent" style={{ touchAction: 'pan-y' }}
          onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} />
      </svg>
      <div className="sr-only"><table>
        <caption>{label}</caption>
        <tbody>{data.filter((d) => d.value != null).map((d) => <tr key={d.date}><th>{fmtDate(d.date, dateFormat)}</th><td>{f(d.value!)} {unit}</td></tr>)}</tbody>
      </table></div>
    </figure>
  )
}
