import type { createClient } from '@/lib/supabase/server'
import { addDays, dayStartIso, localDate, weekStart } from '@/lib/dates'
import { isLift, isRun, type DayType } from '@/lib/today'

type Db = Awaited<ReturnType<typeof createClient>>

export type MealView = {
  id: string; eatenAt: string; title: string; photoUrl: string | null
  kcal: number; protein: number; carbs: number; fat: number
  confidence: string | null; provider: string | null
  // Snap and go: 'estimating' while the AI works in the background, 'failed' if it gave up.
  status: 'ready' | 'estimating' | 'failed'
  items: { name: string; kcal: number; protein: number }[]
}

export type DaySlot = { date: string; kcal: number; protein: number; targetKcal: number | null; logged: boolean; future: boolean }

const n = (v: unknown) => Number(v ?? 0)

export type DayTargets = { dayType: DayType; kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null }

// Targets for every day from..to (inclusive), from that day's activities or its override.
export async function targetsForRange(supabase: Db, from: string, to: string): Promise<Map<string, DayTargets>> {
  const end = addDays(to, 1)
  const [acts, overrides, targets] = await Promise.all([
    supabase.from('activities').select('start_time,activity_type').gte('start_time', dayStartIso(from)).lt('start_time', dayStartIso(end)),
    supabase.from('day_overrides').select('date,day_type').gte('date', from).lt('date', end),
    supabase.from('targets').select('day_type,kcal,protein_g,carbs_g,fat_g'),
  ])
  const out = new Map<string, DayTargets>()
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const types = (acts.data ?? []).filter((a) => localDate(new Date(a.start_time)) === d).map((a) => a.activity_type as string)
    const ran = types.some(isRun)
    const lifted = types.some(isLift)
    const override = (overrides.data ?? []).find((o) => o.date === d)?.day_type as DayType | undefined
    const dayType: DayType = override ?? (ran && lifted ? 'both' : ran ? 'run' : lifted ? 'lift' : 'rest')
    const t = (targets.data ?? []).find((r) => r.day_type === dayType)
    out.set(d, { dayType, kcal: t?.kcal ?? null, protein_g: t?.protein_g ?? null, carbs_g: t?.carbs_g ?? null, fat_g: t?.fat_g ?? null })
  }
  return out
}

export async function getDietDay(supabase: Db, date: string) {
  const today = localDate()
  const week0 = weekStart(date)
  const weekEnd = addDays(week0, 7)

  const [meals, weekMeals, targetMap, override] = await Promise.all([
    supabase.from('meals')
      .select('id,eaten_at,created_at,description,photo_path,kcal,protein_g,carbs_g,fat_g,confidence,provider,meal_items(name,kcal,protein_g)')
      .gte('eaten_at', dayStartIso(date)).lt('eaten_at', dayStartIso(addDays(date, 1)))
      .order('eaten_at', { ascending: true }),
    supabase.from('meals').select('eaten_at,kcal,protein_g')
      .gte('eaten_at', dayStartIso(week0)).lt('eaten_at', dayStartIso(weekEnd)),
    targetsForRange(supabase, week0 < date ? week0 : date, addDays(week0, 6) > date ? addDays(week0, 6) : date),
    supabase.from('day_overrides').select('day_type').eq('date', date).maybeSingle(),
  ])
  const targetFor = (d: string) => targetMap.get(d) ?? { dayType: 'rest' as DayType, kcal: null, protein_g: null, carbs_g: null, fat_g: null }

  const week: DaySlot[] = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(week0, i)
    const dayMeals = (weekMeals.data ?? []).filter((m) => localDate(new Date(m.eaten_at)) === d)
    return {
      date: d,
      kcal: Math.round(dayMeals.reduce((a, m) => a + n(m.kcal), 0)),
      protein: Math.round(dayMeals.reduce((a, m) => a + n(m.protein_g), 0)),
      targetKcal: targetFor(d).kcal,
      logged: dayMeals.length > 0,
      future: d > today,
    }
  })

  const rows = meals.data ?? []
  const paths = rows.map((m) => m.photo_path).filter((p): p is string => !!p)
  const signed = paths.length ? (await supabase.storage.from('meal-photos').createSignedUrls(paths, 3600)).data ?? [] : []
  const photoUrl = new Map(signed.map((s) => [s.path, s.signedUrl]))

  const mealViews: MealView[] = rows.map((m) => ({
    id: m.id, eatenAt: m.eaten_at, title: m.description || 'Meal',
    photoUrl: m.photo_path ? photoUrl.get(m.photo_path) ?? null : null,
    kcal: n(m.kcal), protein: n(m.protein_g), carbs: n(m.carbs_g), fat: n(m.fat_g),
    confidence: m.confidence, provider: m.provider,
    // A meal still 'pending' after 2 minutes means the background estimate died with its function.
    status: m.provider === 'failed' || (m.provider === 'pending' && Date.now() - new Date(m.created_at ?? m.eaten_at).getTime() > 120_000) ? 'failed' as const
      : m.provider === 'pending' ? 'estimating' as const : 'ready' as const,
    items: ((m.meal_items ?? []) as { name: string; kcal: number; protein_g: number }[])
      .map((i) => ({ name: i.name, kcal: n(i.kcal), protein: n(i.protein_g) })),
  }))

  const totals = mealViews.reduce((a, m) => ({ kcal: a.kcal + m.kcal, protein: a.protein + m.protein, carbs: a.carbs + m.carbs, fat: a.fat + m.fat }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 })

  return { date, today, week, meals: mealViews, totals, targets: targetFor(date), dayTypeOverridden: !!override.data }
}

// Meal times for grouping. Hours in the app timezone.
export function mealSlot(iso: string): 'Breakfast' | 'Lunch' | 'Snacks' | 'Dinner' {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Singapore', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(iso)).split(':').map(Number)
  const t = h + m / 60
  if (t < 10.5) return 'Breakfast'
  if (t < 15) return 'Lunch'
  if (t < 17.5) return 'Snacks'
  return 'Dinner'
}
