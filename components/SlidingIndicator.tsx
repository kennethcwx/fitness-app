'use client'

import { useLayoutEffect, useRef, useState } from 'react'

// A highlight that glides to whichever child matches `selector` inside the
// container. The first placement is instant; later moves animate.
export function useSlidingIndicator<T extends HTMLElement>(selector: string, deps: unknown[]) {
  const ref = useRef<T>(null)
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [ready, setReady] = useState(false)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const place = () => {
      const target = el.querySelector<HTMLElement>(selector)
      if (!target) { setBox(null); return }
      const a = el.getBoundingClientRect()
      const b = target.getBoundingClientRect()
      setBox({ x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height })
    }
    place()
    // Turn on the transition after the first paint so it doesn't fly in from 0.
    const id = requestAnimationFrame(() => setReady(true))
    const ro = new ResizeObserver(place)
    ro.observe(el)
    return () => { cancelAnimationFrame(id); ro.disconnect() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  const style: React.CSSProperties = box
    ? { width: box.w, height: box.h, transform: `translate(${box.x}px, ${box.y}px)`, opacity: 1 }
    : { opacity: 0 }
  return { ref, style, ready }
}
