'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { showToast } from '@/lib/toast'

function relative(iso: string | null): string {
  if (!iso) return 'Garmin not synced yet'
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (mins < 1) return 'Garmin synced just now'
  if (mins < 60) return `Garmin synced ${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `Garmin synced ${hours} h ago`
  return `Garmin synced ${Math.round(hours / 24)} d ago`
}

// Pulls the last 3 days from Garmin on demand, e.g. right after a workout,
// instead of waiting for the 07:30 daily sync.
export function SyncButton({ lastSyncAt }: { lastSyncAt: string | null }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState(lastSyncAt)

  async function sync() {
    setBusy(true)
    try {
      const res = await fetch('/api/garmin/sync?days=3')
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.ok) throw new Error(body.error ?? 'Garmin didn’t respond')
      setLast(new Date().toISOString())
      const acts = body.summary?.activities?.rows ?? 0
      showToast('Garmin synced', 'success', `${acts} ${acts === 1 ? 'activity' : 'activities'} and ${body.healthDays} days of sleep and HRV checked.`)
      router.refresh()
    } catch (err) {
      showToast('Garmin sync failed', 'error', `${(err as Error).message}. Try again in a minute.`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sync-row">
      <span className="muted">{busy ? 'Syncing with Garmin…' : relative(last)}</span>
      <button type="button" className="chip" onClick={sync} disabled={busy} aria-label="Sync Garmin now">
        {busy ? <span className="spinner" aria-hidden="true" /> : 'Sync now'}
      </button>
    </div>
  )
}
