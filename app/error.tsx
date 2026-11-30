'use client'

import { startTransition } from 'react'
import { useRouter } from 'next/navigation'

// Shown when a screen fails to load, for example when the connection drops.
export default function ScreenError({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter()
  return (
    <main className="screen" style={{ justifyContent: 'center' }}>
      <section className="card stack">
        <p className="section-title" style={{ margin: 0 }}>This screen didn&apos;t load</p>
        <p className="muted">Check your connection, then try again. Your data is safe.</p>
        <button type="button" className="btn btn-primary" onClick={() => startTransition(() => { router.refresh(); reset() })}>Try again</button>
      </section>
    </main>
  )
}
