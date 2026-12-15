'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { showToast } from '@/lib/toast'

function relative(iso: string | null): string {
  if (!iso) return 'Garmin not synced yet'
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (mins < 1) return 'Garmin synced just now'
  if (mins < 60) return `Garmin synced ${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `Garmin synced ${hours} h ago`
  if (hours < 24 * 7) return `Garmin synced ${Math.round(hours / 24)} d ago`
  return `Garmin last synced ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(iso))}`
}

const STALE_MS = 60 * 60_000 // auto-sync when the last sync is over an hour old
const RETRY_MS = 10 * 60_000 // and not more than once every 10 minutes

// Pulls the last 3 days from Garmin. Runs by itself when you open the app (or
// come back to it) and the data is over an hour old; the button forces it.
export function SyncButton({ lastSyncAt }: { lastSyncAt: string | null }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState(lastSyncAt)
  const [failed, setFailed] = useState<string | null>(null)

  const lastRef = useRef(lastSyncAt)
  lastRef.current = last

  const sync = useCallback(async (quiet = false) => {
    setBusy(true)
    if (!quiet) setFailed(null)
    try {
      // Reach back to the last good sync (3 to 30 days), so a missed stretch backfills.
      const since = lastRef.current ? (Date.now() - new Date(lastRef.current).getTime()) / 86_400_000 : 30
      const days = Math.min(30, Math.max(3, Math.ceil(since) + 1))
      const res = await fetch(`/api/garmin/sync?days=${days}`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.ok) throw new Error(body.error ?? 'Garmin didn’t respond')
      setLast(new Date().toISOString())
      setFailed(null)
      const acts = body.summary?.activities?.rows ?? 0
      if (!quiet) showToast('Garmin synced', 'success', `${acts} ${acts === 1 ? 'activity' : 'activities'} and ${body.healthDays} days of sleep and HRV checked.`)
      router.refresh()
    } catch (err) {
      // Shown under the sync line, not as a toast over the screen.
      if (!quiet) setFailed((err as Error).message)
    } finally {
      setBusy(false)
    }
  }, [router])

  useEffect(() => {
    const maybeSync = () => {
      if (document.visibilityState !== 'visible') return
      const age = lastRef.current ? Date.now() - new Date(lastRef.current).getTime() : Infinity
      let tried = 0
      try { tried = Number(sessionStorage.getItem('autosync-at')) || 0 } catch {}
      if (age < STALE_MS || Date.now() - tried < RETRY_MS) return
      try { sessionStorage.setItem('autosync-at', String(Date.now())) } catch {}
      sync(true)
    }
    maybeSync()
    document.addEventListener('visibilitychange', maybeSync)
    return () => document.removeEventListener('visibilitychange', maybeSync)
  }, [sync])

  return (
    <div className="sync-wrap">
      <div className="sync-row">
        <span className="muted">{busy ? 'Syncing with Garmin…' : relative(last)}</span>
        <button type="button" className="chip" onClick={() => sync()} disabled={busy} aria-label="Sync Garmin now">
          {busy ? <span className="spinner" aria-hidden="true" /> : failed ? 'Try again' : 'Sync now'}
        </button>
      </div>
      {failed && !busy ? (
        <p className="sync-error" role="status">
          <span className="sync-error-dot" aria-hidden="true" />
          <span>Sync didn’t finish: {failed}.</span>
          <button type="button" className="sync-error-x" aria-label="Dismiss" onClick={() => setFailed(null)}>×</button>
        </p>
      ) : null}
    </div>
  )
}
