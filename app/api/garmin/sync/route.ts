import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { bearerMatches, isOwnerSession } from '@/lib/auth'
import { addDays, localDate } from '@/lib/dates'
import { env } from '@/lib/env'
import {
  ENDPOINTS, garminGet, mapActivities, mapDailies, mapHrv, mapSleeps, mapUserMetrics, windowFor,
} from '@/lib/garmin'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Runs daily from Vercel Cron (Authorization: Bearer CRON_SECRET), or on demand
// by the signed-in owner: /api/garmin/sync?days=7 (max 30).
export async function GET(request: Request) {
  const fromCron = bearerMatches(request, env.cronSecret())
  if (!fromCron && !(await isOwnerSession())) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const days = Math.min(30, Math.max(1, Number(new URL(request.url).searchParams.get('days') ?? 2)))
  const admin = createAdminClient()
  const today = localDate()
  const summary: Record<string, { status: number; rows: number }[]> = {}
  const health = new Map<string, Record<string, unknown>>()
  const merge = (rows: { date: string }[]) =>
    rows.forEach((r) => {
      const clean = Object.fromEntries(Object.entries(r).filter(([, v]) => v != null))
      health.set(r.date, { ...(health.get(r.date) ?? {}), ...clean })
    })

  try {
    for (let i = 0; i < days; i++) {
      const date = addDays(today, -i)
      const params = windowFor(date)

      const calls = [
        ['dailies', mapDailies], ['sleeps', mapSleeps], ['hrv', mapHrv], ['userMetrics', mapUserMetrics],
      ] as const
      for (const [name, mapper] of calls) {
        const res = await garminGet(admin, name, ENDPOINTS[name], params)
        const rows = res.status === 200 ? mapper(res.data) : []
        merge(rows)
        ;(summary[name] ??= []).push({ status: res.status, rows: rows.length })
      }

      const acts = await garminGet(admin, 'activities', ENDPOINTS.activities, params)
      const actRows = acts.status === 200 ? mapActivities(acts.data) : []
      if (actRows.length) await admin.from('activities').upsert(actRows, { onConflict: 'id' })
      ;(summary.activities ??= []).push({ status: acts.status, rows: actRows.length })
    }

    const healthRows = [...health.entries()].map(([date, r]) => ({ ...r, date, updated_at: new Date().toISOString() }))
    // One upsert per day: rows carry different columns, and a bulk upsert
    // would write nulls over fields a day's row doesn't include.
    for (const row of healthRows) await admin.from('daily_health').upsert(row, { onConflict: 'date' })
    await admin.rpc('keep_alive')

    return NextResponse.json({ ok: true, days, healthDays: healthRows.length, summary })
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error).message, summary }, { status: 502 })
  }
}
