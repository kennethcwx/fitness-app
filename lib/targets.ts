import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays, dayStartIso, localDate } from '@/lib/dates'

// Suggested food targets for a recomp (build muscle, lose fat, hold weight).
//
// Calories: Garmin's measured daily burn (resting + active), averaged per day
//   type over the last 60 days. Training days are set at maintenance; rest
//   days ~8% below, which gives a small weekly deficit without under-fuelling
//   training.
// Protein:  2.0 g per kg of 7-day average bodyweight, every day.
// Fat:      0.9 g per kg, every day.
// Carbs:    whatever calories remain, so they rise on run and lift days.
//
// A day type the user has overridden is never changed.

export type DayType = 'run' | 'lift' | 'both' | 'rest'
export const DAY_TYPES: DayType[] = ['run', 'lift', 'both', 'rest']

const PROTEIN_G_PER_KG = 2.0
const FAT_G_PER_KG = 0.9
const REST_DAY_FACTOR = 0.92
const FALLBACK_WEIGHT_KG = 68

export type TargetBasis = {
  weightKg: number
  weightSource: 'scale 7-day average' | 'latest reading' | 'default'
  burn: Record<DayType, { avgKcal: number | null; days: number }>
  computedAt: string
}

export type SuggestedTarget = { day_type: DayType; kcal: number; protein_g: number; carbs_g: number; fat_g: number }

const round10 = (n: number) => Math.round(n / 10) * 10

export async function computeSuggestedTargets(db: SupabaseClient): Promise<{ targets: SuggestedTarget[]; basis: TargetBasis }> {
  const today = localDate()
  const from = addDays(today, -60)

  const [{ data: weights }, { data: health }, { data: acts }] = await Promise.all([
    db.from('body_measurements').select('measured_at,weight_kg').not('weight_kg', 'is', null)
      .order('measured_at', { ascending: false }).limit(30),
    db.from('daily_health').select('date,total_kcal').gte('date', from).lt('date', today).not('total_kcal', 'is', null),
    db.from('activities').select('start_time,activity_type').gte('start_time', dayStartIso(from)),
  ])

  // Weight: 7-day average of readings, else the latest reading.
  const weekAgo = Date.now() - 7 * 86_400_000
  const recent = (weights ?? []).filter((w) => new Date(w.measured_at).getTime() >= weekAgo).map((w) => Number(w.weight_kg))
  let weightKg = FALLBACK_WEIGHT_KG
  let weightSource: TargetBasis['weightSource'] = 'default'
  if (recent.length) { weightKg = recent.reduce((a, b) => a + b, 0) / recent.length; weightSource = 'scale 7-day average' }
  else if (weights?.length) { weightKg = Number(weights[0].weight_kg); weightSource = 'latest reading' }

  // Classify each past day by what was done that day (Singapore date).
  const kinds = new Map<string, { run: boolean; lift: boolean }>()
  for (const a of acts ?? []) {
    const d = localDate(new Date(a.start_time))
    const k = kinds.get(d) ?? { run: false, lift: false }
    if (/run/i.test(a.activity_type)) k.run = true
    if (/strength|weight/i.test(a.activity_type)) k.lift = true
    kinds.set(d, k)
  }
  const typeOf = (date: string): DayType => {
    const k = kinds.get(date)
    if (!k) return 'rest'
    return k.run && k.lift ? 'both' : k.run ? 'run' : k.lift ? 'lift' : 'rest'
  }

  const buckets: Record<DayType, number[]> = { run: [], lift: [], both: [], rest: [] }
  for (const h of health ?? []) {
    const kcal = Number(h.total_kcal)
    if (kcal > 800) buckets[typeOf(h.date)].push(kcal) // skip days the watch wasn't worn
  }
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
  const all = Object.values(buckets).flat()
  const overall = avg(all) ?? 2300

  const burn = Object.fromEntries(DAY_TYPES.map((t) => [t, { avgKcal: avg(buckets[t]), days: buckets[t].length }])) as TargetBasis['burn']

  // With fewer than 3 days of a type, borrow from related types.
  const est = (t: DayType): number => {
    if (burn[t].days >= 3) return burn[t].avgKcal!
    if (t === 'both') return Math.max(est('run'), est('lift')) + 150
    if (t === 'rest') return overall - 100
    return overall + 100
  }

  const protein = Math.round(weightKg * PROTEIN_G_PER_KG)
  const fat = Math.round(weightKg * FAT_G_PER_KG)
  const targets = DAY_TYPES.map((t) => {
    const kcal = round10(t === 'rest' ? est('rest') * REST_DAY_FACTOR : est(t))
    const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4))
    return { day_type: t, kcal, protein_g: protein, carbs_g: carbs, fat_g: fat }
  })

  return {
    targets,
    basis: { weightKg: Math.round(weightKg * 10) / 10, weightSource, burn, computedAt: new Date().toISOString() },
  }
}

// Writes suggestions for every day type the user hasn't overridden.
export async function refreshSuggestedTargets(db: SupabaseClient) {
  const { targets, basis } = await computeSuggestedTargets(db)
  const { data: existing } = await db.from('targets').select('day_type,overridden')
  const locked = new Set((existing ?? []).filter((r) => r.overridden).map((r) => r.day_type))
  const now = new Date().toISOString()
  const rows = targets.filter((t) => !locked.has(t.day_type)).map((t) => ({ ...t, overridden: false, updated_at: now }))
  if (rows.length) {
    const { error } = await db.from('targets').upsert(rows, { onConflict: 'day_type' })
    if (error) throw new Error('targets: ' + error.message)
  }
  await db.from('settings').upsert({ key: 'targets_basis', value: basis }, { onConflict: 'key' })
  return { targets, basis, updated: rows.map((r) => r.day_type) }
}
