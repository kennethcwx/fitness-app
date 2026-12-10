import { createClient } from '@/lib/supabase/server'
import { addDays, dayStartIso, localDate, weekStart } from '@/lib/dates'
import { computeReadiness, type DailyHealthRow, type Readiness } from '@/lib/readiness'
import { refreshSuggestedTargets } from '@/lib/targets'
import { getMuscleData } from '@/lib/train'
import { targetsForRange } from '@/lib/diet'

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
  lastSyncAt: string | null
  lastWeighInAt: string | null
  lastWeight: number | null // the latest single reading, so you can see this morning's weigh-in arrived
  nextLift: { name: string; groups: string[] } | null
  hrvWeek: { date: string; hrv: number | null; low: number | null; high: number | null }[]
  weightTrend: (number | null)[] // 7-day average for each of the last 21 days
  habits: { logStreak: number; proteinDays: number; weighDays: number }
}

function mean(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null
}

export async function getToday(): Promise<TodayData> {
  const supabase = await createClient()
  const date = localDate()
  const todayStart = dayStartIso(date)
  const tomorrowStart = dayStartIso(addDays(date, 1))

  const [health, acts, lift, weekRuns, body, meals, override, settings, targetRows, lastHealth, muscles] = await Promise.all([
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
      .not('weight_kg', 'is', null).gte('measured_at', dayStartIso(addDays(date, -27)))
      .order('measured_at', { ascending: false }),
    supabase.from('meals').select('kcal,protein_g,carbs_g,fat_g')
      .gte('eaten_at', todayStart).lt('eaten_at', tomorrowStart),
    supabase.from('day_overrides').select('day_type').eq('date', date).maybeSingle(),
    supabase.from('settings').select('key,value').in('key', ['runs_per_week_target', 'weight_band_kg', 'last_sync']),
    // All four day types in one go, so the right one is picked without a
    // second round trip once the day type is known.
    supabase.from('targets').select('day_type,kcal,protein_g,carbs_g,fat_g'),
    // Fallback for "last synced" before the first sync that records it.
    supabase.from('daily_health').select('updated_at').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    getMuscleData(supabase).catch(() => null),
  ])
  const [recentMeals, recentTargets] = await Promise.all([
    supabase.from('meals').select('eaten_at,protein_g').gte('eaten_at', dayStartIso(addDays(date, -59))),
    targetsForRange(supabase, addDays(date, -7), addDays(date, -1)),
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

  let targetList = targetRows.data ?? []
  if (!targetList.some((r) => r.kcal != null)) {
    // Targets not calculated yet: work them out once, then read again.
    await refreshSuggestedTargets(supabase).catch(() => null)
    targetList = (await supabase.from('targets').select('day_type,kcal,protein_g,carbs_g,fat_g')).data ?? []
  }
  const targetRow = { data: targetList.find((r) => r.day_type === dayType) ?? null }

  const cutoff = dayStartIso(addDays(date, -6))
  const weights = (body.data ?? []) as { measured_at: string; weight_kg: number }[]
  const recent = weights.filter((w) => w.measured_at >= cutoff).map((w) => Number(w.weight_kg))
  const older = weights.filter((w) => w.measured_at < cutoff && w.measured_at >= dayStartIso(addDays(date, -13))).map((w) => Number(w.weight_kg))
  const weightOn = (d: string) => weights.filter((w) => localDate(new Date(w.measured_at)) === d).map((w) => Number(w.weight_kg))
  const weightTrend = Array.from({ length: 21 }, (_, i) => {
    const end = addDays(date, i - 20)
    const vals = Array.from({ length: 7 }, (_, k) => weightOn(addDays(end, -k))).flat()
    return vals.length ? Math.round(mean(vals)! * 10) / 10 : null
  })

  // Habits: days in a row with food logged (today counts once it has a meal),
  // protein target hit in the last 7 full days, weigh-ins in the last 7 days.
  const mealDays = new Map<string, number>()
  for (const m of recentMeals.data ?? []) {
    const d = localDate(new Date(m.eaten_at))
    mealDays.set(d, (mealDays.get(d) ?? 0) + Number(m.protein_g))
  }
  let logStreak = 0
  for (let d = mealDays.has(date) ? date : addDays(date, -1); mealDays.has(d); d = addDays(d, -1)) logStreak++
  const proteinDays = [...recentTargets.entries()]
    .filter(([d, t]) => t.protein_g && (mealDays.get(d) ?? 0) >= t.protein_g * 0.95).length
  const weighDays = new Set(weights.filter((w) => w.measured_at >= cutoff).map((w) => localDate(new Date(w.measured_at)))).size
  const healthRows = (health.data ?? []) as (DailyHealthRow & { date: string })[]
  const num = (v: unknown) => (v == null ? null : Number(v))
  const hrvWeek = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(date, i - 6)
    const r = healthRows.find((h) => h.date === d)
    return { date: d, hrv: num(r?.hrv_overnight_ms), low: num(r?.hrv_baseline_low), high: num(r?.hrv_baseline_high) }
  })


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
    lastSyncAt: (settingMap.last_sync as { at?: string } | undefined)?.at ?? lastHealth.data?.updated_at ?? null,
    nextLift: muscles ? { name: muscles.suggestion.name, groups: muscles.suggestion.groups } : null,
    lastWeighInAt: weights[0]?.measured_at ?? null,
    lastWeight: weights[0] ? Number(weights[0].weight_kg) : null,
    hrvWeek, weightTrend,
    habits: { logStreak, proteinDays, weighDays },
  }
}

// Lightweight: the day type and its targets for any date (used by Diet and
// by the meal-save response), without the rest of the Today data.
export async function getDayTargets(
  supabase: Awaited<ReturnType<typeof createClient>>,
  date: string,
): Promise<{ dayType: DayType; targets: TodayData['targets'] }> {
  const [acts, override, rows] = await Promise.all([
    supabase.from('activities').select('activity_type')
      .gte('start_time', dayStartIso(date)).lt('start_time', dayStartIso(addDays(date, 1))),
    supabase.from('day_overrides').select('day_type').eq('date', date).maybeSingle(),
    supabase.from('targets').select('day_type,kcal,protein_g,carbs_g,fat_g'),
  ])
  const types = (acts.data ?? []).map((a) => a.activity_type as string)
  const ran = types.some(isRun)
  const lifted = types.some(isLift)
  const dayType: DayType = (override.data?.day_type as DayType)
    ?? (ran && lifted ? 'both' : ran ? 'run' : lifted ? 'lift' : 'rest')
  const t = (rows.data ?? []).find((r) => r.day_type === dayType)
  return {
    dayType,
    targets: { kcal: t?.kcal ?? null, protein_g: t?.protein_g ?? null, carbs_g: t?.carbs_g ?? null, fat_g: t?.fat_g ?? null },
  }
}
