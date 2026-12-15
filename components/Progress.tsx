'use client'

import { useEffect, useLayoutEffect, useState } from 'react'

// How a progress value should animate, decided once per mount or value change:
// - 'first': first time in this session → the existing fill-from-empty reveal
// - 'changed': value differs from what you last saw → glide from the old value
// - 'same': nothing changed → no motion at all
type Mode = 'ssr' | 'first' | 'changed' | 'same'

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

function useLastSeen(key: string, value: number) {
  const [state, setState] = useState<{ mode: Mode; from: number; go: boolean }>({ mode: 'ssr', from: value, go: true })
  // Layout effect: on client navigations the old value is in place before the
  // first paint, so there's no flash of the new value.
  useLayoutEffect(() => {
    let mode: Mode = 'first'
    let from = value
    try {
      const played = sessionStorage.getItem('pf:' + key)
      const prev = localStorage.getItem('pf:' + key)
      sessionStorage.setItem('pf:' + key, '1')
      localStorage.setItem('pf:' + key, String(value))
      if (played) {
        if (prev != null && Math.abs(Number(prev) - value) >= 0.5 && !reduced()) { mode = 'changed'; from = Number(prev) }
        else mode = 'same'
      }
    } catch { /* storage blocked: keep the reveal */ }
    setState({ mode, from, go: mode !== 'changed' })
  }, [key, value])
  // Next frame: let the transition carry it from the old value to the new one.
  useEffect(() => {
    if (state.go) return
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setState((s) => ({ ...s, go: true }))))
    return () => cancelAnimationFrame(id)
  }, [state.go])
  const shown = state.go ? value : state.from
  return { mode: state.mode, from: state.from, shown }
}

const crossed = (from: number, to: number, target: number | null) => target != null && target > 0 && from < target * 0.95 && to >= target * 0.95

/** Macro bar fill. Glides from the last value you saw; glows once when it reaches the target. */
export function ProgressBar({ storageKey, label, value, target, tone, over }: {
  storageKey: string; label: string; value: number; target: number | null; tone: 'p' | 'c' | 'f'; over: boolean
}) {
  const { mode, from, shown } = useLastSeen(storageKey, value)
  const pct = target ? Math.min(100, Math.round((shown / target) * 100)) : 0
  const hit = mode === 'changed' && tone === 'p' && crossed(from, value, target)
  return (
    <div className={`bar grow ${tone}${over ? ' over' : ''}${hit ? ' hit' : ''}`} role="progressbar" aria-label={label}
      aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={target ? Math.round(target) : undefined}>
      {/* Full-width fill clipped to the value: glides with clip-path, not width (no layout work per frame). */}
      <span className={`fill${mode === 'changed' ? ' glide' : mode === 'same' ? ' still' : ''}`}
        style={{ clipPath: `inset(0 ${100 - pct}% 0 0 round 3px)` }} />
    </div>
  )
}

/** Protein reached? A check that pops in when you cross it, then stays. */
export function GoalCheck({ storageKey, value, target }: { storageKey: string; value: number; target: number | null }) {
  const { mode, from } = useLastSeen(storageKey + ':goal', value)
  if (target == null || value < target * 0.95) return null
  const pop = mode === 'changed' && crossed(from, value, target)
  return (
    <svg className={`goal-check${pop ? ' pop' : ''}`} viewBox="0 0 16 16" width="14" height="14" aria-label="Goal reached" role="img">
      <circle cx="8" cy="8" r="8" />
      <path d="M4.5 8.3 7 10.6l4.6-5" pathLength={1} />
    </svg>
  )
}

/** Calorie ring that glides from the last value you saw, with a "+520" chip when you've eaten since. */
export function ProgressRing({ storageKey, value, target, size, stroke }: {
  storageKey: string; value: number; target: number | null; size: number; stroke: number
}) {
  const { mode, from, shown } = useLastSeen(storageKey, value)
  const r = (size - stroke) / 2
  const p = target ? Math.min(1, shown / target) : 0
  const over = target != null && value > target * 1.05
  const delta = mode === 'changed' ? Math.round(value - from) : 0
  return (
    <>
      <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" style={{ strokeWidth: stroke }} />
        {target ? (
          <circle cx={size / 2} cy={size / 2} r={r} pathLength={1} transform={`rotate(-90 ${size / 2} ${size / 2})`}
            className={`ring-fill ${over ? 'over' : 'fuel'}${mode === 'changed' ? ' glide' : mode === 'same' ? ' still' : ''}${p === 0 ? ' empty' : ''}`}
            style={{ strokeWidth: stroke, ['--p' as string]: p }} />
        ) : null}
      </svg>
      {delta >= 10 ? <span className="ring-delta mono" aria-hidden="true">+{delta.toLocaleString('en-US')}</span> : null}
    </>
  )
}

/** "New" tag that pops in once when something (a weigh-in) arrived since your last visit. */
export function NewTag({ id }: { id: string | null }) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (!id) return
    try {
      const seen = localStorage.getItem('new:weigh-in')
      localStorage.setItem('new:weigh-in', id)
      if (seen && seen !== id) setShow(true)
    } catch { /* ignore */ }
  }, [id])
  return show ? <span className="new-tag">New</span> : null
}
