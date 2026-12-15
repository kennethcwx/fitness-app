'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

// While a meal is estimating in the background, re-check every 3 s so its
// numbers drop in by themselves. Stops after 2 minutes (the meal then shows
// as "Couldn't estimate").
export function RefreshWhile({ active }: { active: boolean }) {
  const router = useRouter()
  useEffect(() => {
    if (!active) return
    const started = Date.now()
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - started > 125_000) { clearInterval(id); router.refresh(); return }
      router.refresh()
    }, 3000)
    return () => clearInterval(id)
  }, [active, router])
  return null
}
