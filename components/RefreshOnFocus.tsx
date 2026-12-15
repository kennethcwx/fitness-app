'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

// Home-screen apps on iPhone have no pull-to-refresh. Whenever the app comes
// back to the foreground (after a few seconds away), reload the screen's data
// so a weigh-in the Shortcut just sent, or a meal logged elsewhere, shows up.
// It used to wait a full minute, which missed the scale: you close Xiaomi Home
// and switch back here within seconds.
export function RefreshOnFocus() {
  const router = useRouter()
  const hiddenAt = useRef<number | null>(null)

  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now()
      else if (hiddenAt.current && Date.now() - hiddenAt.current > 3_000) router.refresh()
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [router])

  return null
}
