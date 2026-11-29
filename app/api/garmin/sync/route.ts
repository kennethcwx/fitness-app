import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { bearerMatches, isOwnerSession } from '@/lib/auth'
import { addDays, localDate } from '@/lib/dates'
import { env } from '@/lib/env'
import { refreshSuggestedTargets } from '@/lib/targets'
import {
  ENDPOINTS, garminGet, mapActivities, mapDailySummaries, mapHrv, mapSleep, mapVo2max, mapWeights,
} from '@/lib/garmin'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Runs daily from Vercel Cron (Authorization: Bearer CRON_SECRET), or on demand
// by the signed-in owner: /api/garmin/sync?days=30 (max 90) to backfill.
export async function GET(request: Request) {
  const fromCron = bearerMatches(request, env.cronSecret())
  if (!fromCron && !(await isOwnerSession())) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const days = Math.min(90, Math.max(1, Number(new URL(request.url).searchParams.get('days') ?? 3)))
  const to = localDate()
  const from = addDays(to, -(days - 1))
  const admin = createAdminClient()
  const summary: Record<string, { status: number; rows: number }> = {}

  const health = new Map<string, Record<string, unknown>>()
  const merge = (rows: { date: string }[]) =>
    rows.forEach((r) => {
      const clean = Object.fromEntries(Object.entries(r).filter(([, v]) => v != null))
      health.set(r.date, { ...(health.get(r.date) ?? {}), ...clean })
    })

  try {
    const healthCalls = [
      ['dailySummaries', ENDPOINTS.dailySummaries, mapDailySummaries],
      ['sleep', ENDPOINTS.sleep, mapSleep],
      ['hrv', ENDPOINTS.hrv, mapHrv],
      ['vo2max', ENDPOINTS.vo2max, mapVo2max],
    ] as const
    // Some Garmin endpoints reject long ranges (sleep fails past ~30 days),
    // so long syncs are split into 28-day windows.
    const windows: [string, string][] = []
    for (let start = from; start <= to; start = addDays(start, 28)) {
      const end = addDays(start, 27)
      windows.push([start, end < to ? end : to])
    }
    for (const [name, endpoint, mapper] of healthCalls) {
      let rowCount = 0
      let status = 200
      for (const [wFrom, wTo] of windows) {
        const { path, params } = endpoint(wFrom, wTo)
        const res = await garminGet(admin, name, path, params)
        if (res.status !== 200) status = res.status
        const rows = res.status === 200 ? mapper(res.data) : []
        merge(rows)
        rowCount += rows.length
      }
      summary[name] = { status, rows: rowCount }
    }

    // One upsert per day: rows carry different columns, and a bulk upsert
    // would write nulls over fields a day's row doesn't include.
    for (const [date, row] of health) {
      const { error } = await admin.from('daily_health').upsert({ ...row, date, updated_at: new Date().toISOString() }, { onConflict: 'date' })
      if (error) throw new Error('daily_health: ' + error.message)
    }

    const acts = ENDPOINTS.activities(from, to)
    const actRes = await garminGet(admin, 'activities', acts.path, acts.params)
    const { activities, liftSets } = actRes.status === 200 ? mapActivities(actRes.data) : { activities: [], liftSets: [] }
    if (activities.length) {
      const { error } = await admin.from('activities').upsert(activities, { onConflict: 'id' })
      if (error) throw new Error('activities: ' + error.message)
    }
    if (liftSets.length) {
      const { error } = await admin.from('lift_sets').upsert(liftSets, { onConflict: 'activity_id,set_index' })
      if (error) throw new Error('lift_sets: ' + error.message)
    }
    summary.activities = { status: actRes.status, rows: activities.length }
    summary.liftSets = { status: actRes.status, rows: liftSets.length }

    const w = ENDPOINTS.weight(from, to)
    const wRes = await garminGet(admin, 'weight', w.path, w.params)
    const weights = wRes.status === 200 ? mapWeights(wRes.data) : []
    if (weights.length) {
      const { error } = await admin.from('body_measurements')
        .upsert(weights, { onConflict: 'source,measured_at', ignoreDuplicates: true })
      if (error) throw new Error('body_measurements: ' + error.message)
    }
    summary.weight = { status: wRes.status, rows: weights.length }

    const t = await refreshSuggestedTargets(admin)
    summary.targets = { status: 200, rows: t.updated.length }

    await admin.rpc('keep_alive')
    return NextResponse.json({ ok: true, from, to, healthDays: health.size, summary })
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error).message, summary }, { status: 502 })
  }
}
