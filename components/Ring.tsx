// Progress ring: lime up to target, orange once 5% over.
export function Ring({ value, target, size, stroke, className = '' }: { value: number; target: number | null; size: number; stroke: number; className?: string }) {
  const r = (size - stroke) / 2
  const p = target ? Math.min(1, value / target) : 0
  const over = target != null && value > target * 1.05
  return (
    <svg className={`ring ${className}`} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" style={{ strokeWidth: stroke }} />
      {p > 0 ? (
        <circle cx={size / 2} cy={size / 2} r={r} pathLength={1} transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className={`ring-fill ${over ? 'over' : 'fuel'}`} style={{ strokeWidth: stroke, ['--p' as string]: p }} />
      ) : null}
    </svg>
  )
}
