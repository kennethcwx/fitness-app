// Tiny trend line. Null values are gaps; the line joins the points that exist.
// lowerIsBetter flips the y axis so "better" always points up (race times).

export function Sparkline({ values, lowerIsBetter = false, label, width = 140, height = 30 }: {
  values: (number | null)[]; lowerIsBetter?: boolean; label: string; width?: number; height?: number
}) {
  const pts = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v != null)
  if (pts.length < 2) return null
  const min = Math.min(...pts.map((p) => p.v))
  const max = Math.max(...pts.map((p) => p.v))
  const span = max - min || 1
  const pad = 3
  const x = (i: number) => pad + (i / Math.max(1, values.length - 1)) * (width - pad * 2)
  const y = (v: number) => {
    const t = (v - min) / span
    return pad + (lowerIsBetter ? t : 1 - t) * (height - pad * 2)
  }
  const d = pts.map((p, n) => `${n ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ')
  const last = pts.at(-1)!
  return (
    <svg className="spark" width="100%" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <path d={d} pathLength={1} className="spark-line" />
      <circle cx={x(last.i)} cy={y(last.v)} r={2.5} className="spark-dot" />
    </svg>
  )
}
