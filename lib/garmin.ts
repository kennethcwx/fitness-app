import { env } from '@/lib/env'
import type { SupabaseClient } from '@supabase/supabase-js'
import { dayStartIso } from '@/lib/dates'

// Garmin Connect Personal API client.
//
// Confirmed from Garmin's docs: the token exchange below.
// NOT yet confirmed: the data endpoint paths and response shapes. The paths in
// ENDPOINTS follow Garmin's Health API conventions as a starting guess. Every
// response is stored raw in garmin_raw, so once real responses come back the
// paths and mappers can be corrected without losing data. Use /api/garmin/probe
// to try paths from the Swagger docs.

const TOKEN_URL =
  'https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token'

let cached: { token: string; expiresAt: number } | null = null

export async function getGarminToken(): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { Authorization: `ApiKey ${env.garminApiKey()}` },
    cache: 'no-store',
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Garmin token request failed (${res.status}): ${text.slice(0, 300)}`)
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
  params: Record<string, string | number>,
): Promise<{ status: number; data: unknown }> {
  const token = await getGarminToken()
  const url = new URL(path, env.garminApiBase())
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)))
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, cache: 'no-store' })
  const text = await res.text()
  let data: unknown = text
  try { data = JSON.parse(text) } catch { /* keep text */ }
  await admin.from('garmin_raw').insert({ endpoint: name, request_params: { path, ...params }, status: res.status, payload: data })
  return { status: res.status, data }
}

// Time window helpers: Health API style endpoints take epoch seconds and a
// window of at most 24 hours.
export function windowFor(date: string) {
  const start = Math.floor(new Date(dayStartIso(date)).getTime() / 1000)
  return { uploadStartTimeInSeconds: start, uploadEndTimeInSeconds: start + 86_399 }
}

type Row = Record<string, unknown>
const asList = (data: unknown): Row[] => (Array.isArray(data) ? (data as Row[]) : [])
const num = (v: unknown): number | null => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v))

export const ENDPOINTS = {
  dailies: '/wellness-api/rest/dailies',
  sleeps: '/wellness-api/rest/sleeps',
  hrv: '/wellness-api/rest/hrv',
  userMetrics: '/wellness-api/rest/userMetrics',
  activities: '/wellness-api/rest/activities',
}

// Mappers from Health API style summaries to our tables. Each returns
// partial rows keyed by calendar date; missing fields are left out.
export function mapDailies(data: unknown) {
  return asList(data).map((d) => ({
    date: String(d.calendarDate),
    steps: num(d.steps),
    resting_hr: num(d.restingHeartRateInBeatsPerMinute),
    active_kcal: num(d.activeKilocalories),
    total_kcal:
      num(d.activeKilocalories) != null && num(d.bmrKilocalories) != null
        ? Number(d.activeKilocalories) + Number(d.bmrKilocalories)
        : null,
  }))
}

export function mapSleeps(data: unknown) {
  return asList(data).map((s) => {
    const score = s.overallSleepScore as Row | undefined
    return { date: String(s.calendarDate), sleep_seconds: num(s.durationInSeconds), sleep_score: num(score?.value) }
  })
}

export function mapHrv(data: unknown) {
  return asList(data).map((h) => ({ date: String(h.calendarDate), hrv_overnight_ms: num(h.lastNightAvg) }))
}

export function mapUserMetrics(data: unknown) {
  return asList(data).map((m) => ({ date: String(m.calendarDate), vo2max: num(m.vo2Max) }))
}

export function mapActivities(data: unknown) {
  return asList(data)
    .filter((a) => a.activityId != null || a.summaryId != null)
    .map((a) => {
      const paceMin = num(a.averagePaceInMinutesPerKilometer)
      return {
        id: String(a.activityId ?? a.summaryId),
        start_time: new Date(Number(a.startTimeInSeconds) * 1000).toISOString(),
        activity_type: String(a.activityType ?? 'unknown').toLowerCase(),
        name: (a.activityName as string) ?? null,
        duration_s: num(a.durationInSeconds),
        distance_m: num(a.distanceInMeters),
        avg_hr: num(a.averageHeartRateInBeatsPerMinute),
        max_hr: num(a.maxHeartRateInBeatsPerMinute),
        calories: num(a.activeKilocalories),
        avg_pace_s_per_km: paceMin != null ? Math.round(paceMin * 60) : null,
        raw: a,
        updated_at: new Date().toISOString(),
      }
    })
}
