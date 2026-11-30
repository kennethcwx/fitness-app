'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

// Home-screen apps on iPhone have no pull-to-refresh. When the app comes
// back to the foreground after a minute or more, reload the screen's data
// so numbers (meals, weigh-ins, Garmin) aren't stale.
export function RefreshOnFocus() {
  const router = useRouter()
  const hiddenAt = useRef<number | null>(null)

  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now()
      else if (hiddenAt.current && Date.now() - hiddenAt.current > 60_000) router.refresh()
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [router])

  return null
}
