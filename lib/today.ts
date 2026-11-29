import { createClient } from '@/lib/supabase/server'
import { addDays, dayStartIso, localDate, weekStart } from '@/lib/dates'
import { computeReadiness, type DailyHealthRow, type Readiness } from '@/lib/readiness'
import { refreshSuggestedTargets } from '@/lib/targets'

export type DayType = 'run' | 'lift' | 'both' | 'rest'

type ActivityRow = {
  id: string
  start_time: string
  activity_type: string
  name: string | null
  distance_m: number | null
  duration_s: number | null
  avg_pace_s_per_km: number | null
}

export const isRun = (t: string) => /run/i.test(t)
export const isLift = (t: string) => /strength|weight/i.test(t)

export type TodayData = {
  date: string
  readiness: Readiness
  dayType: DayType
  dayTypeSource: 'override' | 'activity' | 'guess'
  todayActivities: ActivityRow[]
  lastLift: ActivityRow | null
  runsThisWeek: number
  runsTarget: number
  weight7d: number | null
  weightPrev7d: number | null
  weightBand: [number, number]
  eaten: { kcal: number; protein_g: number; carbs_g: number; fat_g: number }
  targets: { kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null }
}

function mean(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null
}

export async function getToday(): Promise<TodayData> {
  const supabase = await createClient()
  const date = localDate()
  const todayStart = dayStartIso(date)
  const tomorrowStart = dayStartIso(addDays(date, 1))

  const [health, acts, lift, weekRuns, body, meals, override, settings] = await Promise.all([
    supabase.from('daily_health').select('date,sleep_seconds,sleep_score,hrv_overnight_ms,hrv_baseline_low,hrv_baseline_high,resting_hr')
      .lte('date', date).order('date', { ascending: false }).limit(8),
    supabase.from('activities').select('id,start_time,activity_type,name,distance_m,duration_s,avg_pace_s_per_km')
      .gte('start_time', todayStart).lt('start_time', tomorrowStart),
    supabase.from('activities').select('id,start_time,activity_type,name,distance_m,duration_s,avg_pace_s_per_km')
      .or('activity_type.ilike.%strength%,activity_type.ilike.%weight%')
      .order('start_time', { ascending: false }).limit(1),
    supabase.from('activities').select('id,activity_type')
      .gte('start_time', dayStartIso(weekStart(date))).ilike('activity_type', '%run%'),
    supabase.from('body_measurements').select('measured_at,weight_kg')
      .not('weight_kg', 'is', null).gte('measured_at', dayStartIso(addDays(date, -13)))
      .order('measured_at', { ascending: false }),
    supabase.from('meals').select('kcal,protein_g,carbs_g,fat_g')
      .gte('eaten_at', todayStart).lt('eaten_at', tomorrowStart),
    supabase.from('day_overrides').select('day_type').eq('date', date).maybeSingle(),
    supabase.from('settings').select('key,value').in('key', ['runs_per_week_target', 'weight_band_kg']),
  ])

  const todayActivities = (acts.data ?? []) as ActivityRow[]
  const ran = todayActivities.some((a) => isRun(a.activity_type))
  const lifted = todayActivities.some((a) => isLift(a.activity_type))

  let dayType: DayType = 'rest'
  let dayTypeSource: TodayData['dayTypeSource'] = 'guess'
  if (override.data?.day_type) {
    dayType = override.data.day_type as DayType
    dayTypeSource = 'override'
  } else if (ran || lifted) {
    dayType = ran && lifted ? 'both' : ran ? 'run' : 'lift'
    dayTypeSource = 'activity'
  }

  let targetRow = await supabase.from('targets').select('kcal,protein_g,carbs_g,fat_g').eq('day_type', dayType).maybeSingle()
  if (targetRow.data && targetRow.data.kcal == null) {
    // Targets not calculated yet: work them out once, then read again.
    await refreshSuggestedTargets(supabase).catch(() => null)
    targetRow = await supabase.from('targets').select('kcal,protein_g,carbs_g,fat_g').eq('day_type', dayType).maybeSingle()
  }

  const cutoff = dayStartIso(addDays(date, -6))
  const weights = (body.data ?? []) as { measured_at: string; weight_kg: number }[]
  const recent = weights.filter((w) => w.measured_at >= cutoff).map((w) => Number(w.weight_kg))
  const older = weights.filter((w) => w.measured_at < cutoff).map((w) => Number(w.weight_kg))

  const eaten = (meals.data ?? []).reduce(
    (acc, m) => ({
      kcal: acc.kcal + Number(m.kcal), protein_g: acc.protein_g + Number(m.protein_g),
      carbs_g: acc.carbs_g + Number(m.carbs_g), fat_g: acc.fat_g + Number(m.fat_g),
    }),
    { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
  )

  const settingMap = Object.fromEntries((settings.data ?? []).map((s) => [s.key, s.value]))

  return {
    date,
    readiness: computeReadiness((health.data ?? []) as DailyHealthRow[]),
    dayType,
    dayTypeSource,
    todayActivities,
    lastLift: ((lift.data ?? [])[0] as ActivityRow) ?? null,
    runsThisWeek: (weekRuns.data ?? []).length,
    runsTarget: Number(settingMap.runs_per_week_target ?? 2),
    weight7d: mean(recent),
    weightPrev7d: mean(older),
    weightBand: (settingMap.weight_band_kg as [number, number]) ?? [65, 70],
    eaten,
    targets: {
      kcal: targetRow.data?.kcal ?? null, protein_g: targetRow.data?.protein_g ?? null,
      carbs_g: targetRow.data?.carbs_g ?? null, fat_g: targetRow.data?.fat_g ?? null,
    },
  }
}
