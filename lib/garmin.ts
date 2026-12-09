import { env } from '@/lib/env'
import type { SupabaseClient } from '@supabase/supabase-js'
import { musclesFor, prettyExercise } from '@/lib/muscles'

// Garmin Connect Personal API client. Paths and field names confirmed against
// the Personal API Swagger docs and real responses (Nov 2026). Every response
// is also stored raw in garmin_raw.

const TOKEN_URL =
  'https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token'

let cached: { token: string; expiresAt: number } | null = null

export async function getGarminToken(): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token
  // Garmin's sign-in server sometimes times out (502/503/504 with an HTML
  // error page). Those usually clear within seconds, so retry twice.
  let res: Response | null = null
  let text = ''
  for (const wait of [0, 2000, 5000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait))
    try {
      res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { Authorization: `ApiKey ${env.garminApiKey()}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      })
      text = await res.text()
    } catch {
      res = null // network error or our own timeout: retry
      continue
    }
    if (![502, 503, 504].includes(res.status)) break
  }
  if (!res) throw new Error("Garmin's sign-in server didn't answer. It's busy on Garmin's side")
  if (!res.ok) {
    if (res.status === 500 && !text.trim()) {
      throw new Error('Garmin refused the sign-in from this server (500, empty reply). This is Garmin blocking some cloud networks, not your key')
    }
    if ([502, 503, 504].includes(res.status)) {
      throw new Error(`Garmin's sign-in server is busy (${res.status}). This is on Garmin's side, not the app`)
    }
    // Never show a raw HTML error page in the app.
    const detail = /^\s*</.test(text) ? 'Garmin sent an error page' : text.slice(0, 200)
    throw new Error(`Garmin sign-in failed (${res.status}): ${detail}`)
  }
  let body: Record<string, unknown> = {}
  try { body = JSON.parse(text) } catch { /* plain-text token */ }
  const token = String(body.access_token ?? body.accessToken ?? body.token ?? text).trim()
  const expiresIn = Number(body.expires_in ?? body.expiresIn ?? 3600)
  cached = { token, expiresAt: Date.now() + expiresIn * 1000 }
  return token
}

export async function garminGet(
  admin: SupabaseClient,
  name: string,
  path: string,
  params: Record<string, string | number> = {},
  options: { storeRaw?: boolean } = {},
): Promise<{ status: number; data: unknown }> {
  const token = await getGarminToken()
  const url = new URL(path, env.garminApiBase())
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)))
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, cache: 'no-store' })
  const text = await res.text()
  let data: unknown = text
  try { data = JSON.parse(text) } catch { /* keep text */ }
  if (options.storeRaw !== false) {
    await admin.from('garmin_raw').insert({ endpoint: name, request_params: { path, ...params }, status: res.status, payload: data })
  }
  return { status: res.status, data }
}

type Row = Record<string, unknown>
const asList = (data: unknown): Row[] => (Array.isArray(data) ? (data as Row[]) : [])
const obj = (v: unknown): Row => (v && typeof v === 'object' ? (v as Row) : {})
const num = (v: unknown): number | null => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v))

// Garmin returns GMT times as "2026-11-27 10:15:31" with no zone marker.
const gmtToIso = (s: unknown) => new Date(String(s).replace(' ', 'T') + 'Z').toISOString()

export const ENDPOINTS = {
  dailySummaries: (from: string, to: string) =>
    ({ path: '/usersummary-service/v2/dailysummaries', params: { startDate: from, endDate: to } }),
  sleep: (from: string, to: string) =>
    ({ path: '/sleep-service/sleep/dailySleepSummariesByDate', params: { startDate: from, endDate: to } }),
  hrv: (from: string, to: string) => ({ path: `/hrv-service/hrv/daily/${from}/${to}`, params: {} }),
  vo2max: (from: string, to: string) => ({ path: `/metrics-service/metrics/maxmet/daily/${from}/${to}`, params: {} }),
  weight: (from: string, to: string) => ({ path: `/weight-service/weight/range/${from}/${to}`, params: {} }),
  activities: (from: string, to: string) =>
    ({ path: '/activitylist-service/activities/search/activities', params: { startDate: from, endDate: to, limit: 100 } }),
}

export function mapDailySummaries(data: unknown) {
  return asList(obj(data).data).map((d) => {
    const cal = obj(d.calories)
    const hr = obj(d.heartRate)
    const steps = obj(obj(d.movement).steps)
    return {
      date: String(d.calendarDate),
      steps: num(steps.value),
      resting_hr: num(hr.restingValue),
      total_kcal: num(cal.burnedTotal),
      active_kcal: num(cal.burnedActive),
    }
  })
}

export function mapSleep(data: unknown) {
  return asList(data).map((s) => ({
    date: String(s.calendarDate),
    sleep_seconds: num(s.sleepTimeSeconds),
    sleep_score: num(obj(obj(s.sleepScores).overall).value),
  }))
}

export function mapHrv(data: unknown) {
  return asList(obj(data).hrvSummaries).map((h) => {
    const base = obj(h.baseline)
    return {
      date: String(h.calendarDate),
      hrv_overnight_ms: num(h.lastNightAvg),
      hrv_baseline_low: num(base.balancedLow),
      hrv_baseline_high: num(base.balancedUpper),
    }
  })
}

export function mapVo2max(data: unknown) {
  return asList(data)
    .map((m) => obj(m.generic))
    .filter((g) => g.calendarDate)
    .map((g) => ({ date: String(g.calendarDate), vo2max: num(g.vo2MaxPreciseValue ?? g.vo2MaxValue) }))
}

// Weights entered in or synced to Garmin Connect (grams). Kept as a backup
// source next to the scale's Shortcut readings.
export function mapWeights(data: unknown) {
  return asList(obj(data).dailyWeightSummaries)
    .map((d) => obj(d.latestWeight))
    .filter((w) => num(w.weight) != null && num(w.timestampGMT) != null)
    .map((w) => ({
      measured_at: new Date(Number(w.timestampGMT)).toISOString(),
      source: 'garmin',
      weight_kg: Number(w.weight) / 1000,
      body_fat_pct: num(w.bodyFat),
      bmi: num(w.bmi),
    }))
}

export function mapActivities(data: unknown) {
  const activities = asList(data).map((a) => {
    const speed = num(a.averageSpeed)
    return {
      id: String(a.activityId),
      start_time: gmtToIso(a.startTimeGMT),
      activity_type: String(obj(a.activityType).typeKey ?? 'unknown'),
      name: (a.activityName as string) ?? null,
      duration_s: num(a.duration),
      distance_m: num(a.distance),
      avg_hr: num(a.averageHR),
      max_hr: num(a.maxHR),
      calories: num(a.calories),
      avg_pace_s_per_km: speed && speed > 0 ? Math.round(1000 / speed) : null,
      training_load: num(a.activityTrainingLoad),
      raw: a,
      updated_at: new Date().toISOString(),
    }
  })

  const liftSets = asList(data).flatMap((a) =>
    asList(a.summarizedExerciseSets).map((s, i) => {
      const category = (s.category as string) ?? null
      const sub = (s.subCategory as string) ?? null
      const maxWeight = num(s.maxWeight)
      const volume = num(s.volume)
      return {
        activity_id: String(a.activityId),
        set_index: i,
        exercise: prettyExercise(category, sub),
        category,
        muscle_groups: musclesFor(category, sub),
        sets: num(s.sets),
        reps: num(s.reps),
        weight_kg: maxWeight != null ? maxWeight / 1000 : null,
        volume_kg: volume != null ? volume / 1000 : null,
        duration_s: num(s.duration) != null ? Math.round(Number(s.duration) / 1000) : null,
      }
    }),
  )

  return { activities, liftSets }
}
