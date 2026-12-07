import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { bearerMatches, isOwnerSession } from '@/lib/auth'
import { addDays, localDate } from '@/lib/dates'
import { env } from '@/lib/env'
import { isLift } from '@/lib/today'
import { refreshSuggestedTargets } from '@/lib/targets'
import {
  ENDPOINTS, garminGet, mapActivities, mapDailySummaries, mapHrv, mapSleep, mapVo2max, mapWeights,
} from '@/lib/garmin'

export const dynamic = 'force-dynamic'
// Since 4 Dec 2026 Garmin's token service answers 500 (empty body) to some
// cloud networks, including AWS Asia regions like Vercel's sin1. US East still
// works, so Garmin calls run there; the rest of the app stays in Singapore.
export const preferredRegion = 'iad1'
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

    // All Garmin requests run at once instead of one after another.
    // Workouts are re-read for at least 3 weeks, so exercises you name in
    // Garmin after the fact (on older sessions) come through on the next sync.
    const actsFrom = addDays(to, -20) < from ? addDays(to, -20) : from
    const acts = ENDPOINTS.activities(actsFrom, to)
    const w = ENDPOINTS.weight(from, to)
    const [healthResults, actRes, wRes] = await Promise.all([
      Promise.all(healthCalls.flatMap(([name, endpoint, mapper]) =>
        windows.map(async ([wFrom, wTo]) => {
          const { path, params } = endpoint(wFrom, wTo)
          const res = await garminGet(admin, name, path, params)
          return { name, status: res.status, rows: res.status === 200 ? mapper(res.data) : [] }
        }))),
      garminGet(admin, 'activities', acts.path, acts.params),
      garminGet(admin, 'weight', w.path, w.params),
    ])

    for (const r of healthResults) {
      merge(r.rows)
      const prev = summary[r.name] ?? { status: 200, rows: 0 }
      summary[r.name] = { status: r.status !== 200 ? r.status : prev.status, rows: prev.rows + r.rows.length }
    }

    // Days are grouped by which fields they carry, then each group is saved
    // in one request. Mixing shapes in one bulk upsert would write nulls over
    // fields a day's row doesn't include.
    const now = new Date().toISOString()
    const groups = new Map<string, Record<string, unknown>[]>()
    for (const [date, row] of health) {
      const full = { ...row, date, updated_at: now }
      const key = Object.keys(full).sort().join(',')
      groups.set(key, [...(groups.get(key) ?? []), full])
    }

    const { activities, liftSets } = actRes.status === 200 ? mapActivities(actRes.data) : { activities: [], liftSets: [] }
    const weights = wRes.status === 200 ? mapWeights(wRes.data) : []

    const writes = await Promise.all([
      ...[...groups.values()].map((rows) => admin.from('daily_health').upsert(rows, { onConflict: 'date' }).then((r) => ['daily_health', r.error] as const)),
      activities.length
        ? admin.from('activities').upsert(activities, { onConflict: 'id' }).then((r) => ['activities', r.error] as const)
        : Promise.resolve(['activities', null] as const),
      weights.length
        ? admin.from('body_measurements').upsert(weights, { onConflict: 'source,measured_at', ignoreDuplicates: true }).then((r) => ['body_measurements', r.error] as const)
        : Promise.resolve(['body_measurements', null] as const),
    ])
    for (const [table, error] of writes) if (error) throw new Error(`${table}: ${error.message}`)

    // Lift sets reference activities, so they're saved after them. Each
    // strength workout's sets are replaced whole: when you rename sets in
    // Garmin its exercise list changes shape, and patching rows by position
    // left stale "Unknown" groups behind.
    const strengthIds = activities.filter((a) => isLift(String(a.activity_type ?? ''))).map((a) => a.id)
    if (strengthIds.length) {
      const { error: delError } = await admin.from('lift_sets').delete().in('activity_id', strengthIds)
      if (delError) throw new Error('lift_sets: ' + delError.message)
    }
    if (liftSets.length) {
      const { error } = await admin.from('lift_sets').insert(liftSets)
      if (error) throw new Error('lift_sets: ' + error.message)
    }
    summary.activities = { status: actRes.status, rows: activities.length }
    summary.liftSets = { status: actRes.status, rows: liftSets.length }
    summary.weight = { status: wRes.status, rows: weights.length }

    const t = await refreshSuggestedTargets(admin)
    summary.targets = { status: 200, rows: t.updated.length }

    await admin.from('settings').upsert({
      key: 'last_sync',
      value: { at: new Date().toISOString(), days, activities: activities.length, healthDays: health.size },
    }, { onConflict: 'key' })
    return NextResponse.json({ ok: true, from, to, healthDays: health.size, summary })
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error).message, summary }, { status: 502 })
  }
}
