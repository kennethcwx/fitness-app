'use client'

import { useEffect, useState } from 'react'

function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.round(seconds % 60).toString().padStart(2, '0')
  return h ? `${h}:${m.toString().padStart(2, '0')}:${s}` : `${m}:${s}`
}

/** Shows a time. If it changed since the last visit, ticks from the old value to the new one. */
export function CountUpTime({ seconds, storageKey }: { seconds: number; storageKey: string }) {
  const [shown, setShown] = useState(seconds)
  const [dir, setDir] = useState<'' | 'faster' | 'slower'>('')

  useEffect(() => {
    let prev: number | null = null
    try {
      prev = Number(localStorage.getItem(storageKey)) || null
      localStorage.setItem(storageKey, String(seconds))
    } catch { return }
    if (!prev || prev === seconds || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    setDir(seconds < prev ? 'faster' : 'slower')
    const from = prev
    const start = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 900)
      const eased = 1 - Math.pow(1 - p, 3)
      setShown(Math.round(from + (seconds - from) * eased))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [seconds, storageKey])

  return <span className={`countup ${dir}`}>{formatTime(shown)}</span>
}

/**
 * A number that ticks up from zero the first time it's shown in a session,
 * and from its last shown value when it has changed since.
 */
export function CountUpNumber({ value, storageKey, decimals = 0 }: { value: number; storageKey: string; decimals?: number }) {
  const [shown, setShown] = useState(value)
  useEffect(() => {
    let from: number | null = null
    try {
      const played = sessionStorage.getItem('cu:' + storageKey)
      const prev = localStorage.getItem('cu:' + storageKey)
      from = !played ? 0 : prev != null && Number(prev) !== value ? Number(prev) : null
      sessionStorage.setItem('cu:' + storageKey, '1')
      localStorage.setItem('cu:' + storageKey, String(value))
    } catch { return }
    if (from == null || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const start = performance.now()
    const begin = from
    let raf = 0
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 700)
      setShown(begin + (value - begin) * (1 - Math.pow(1 - p, 3)))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, storageKey])
  return <>{shown.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</>
}
