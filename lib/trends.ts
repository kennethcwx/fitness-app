import type { createClient } from '@/lib/supabase/server'
import { addDays, dayStartIso, localDate, weekStart } from '@/lib/dates'
import { targetsForRange } from '@/lib/diet'

type Db = Awaited<ReturnType<typeof createClient>>

export type Point = { date: string; value: number | null }
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const r1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10)

function days(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

export async function getTrends(supabase: Db, rangeDays = 90) {
  const today = localDate()
  const bodyFrom = addDays(today, -Math.max(rangeDays, 42))
  const foodFrom = addDays(today, -27)
  const weeksFrom = addDays(weekStart(today), -7 * 7) // 8 weeks incl. this one

  const [body, meals, targets, health, lifts, runs, settings] = await Promise.all([
    supabase.from('body_measurements').select('measured_at,weight_kg,body_fat_pct,waist_cm')
      .gte('measured_at', dayStartIso(bodyFrom)).order('measured_at'),
    supabase.from('meals').select('eaten_at,kcal,protein_g').gte('eaten_at', dayStartIso(foodFrom)),
    targetsForRange(supabase, foodFrom, today),
    supabase.from('daily_health').select('date,sleep_seconds,hrv_overnight_ms,hrv_baseline_low,hrv_baseline_high')
      .gte('date', foodFrom).order('date'),
    supabase.from('lift_sets').select('sets,activities!inner(start_time)').gte('activities.start_time', dayStartIso(weeksFrom)),
    supabase.from('activities').select('start_time,distance_m').ilike('activity_type', '%run%').gte('start_time', dayStartIso(weeksFrom)),
    supabase.from('settings').select('key,value').in('key', ['weight_band_kg', 'height_cm']),
  ])
  const setting = Object.fromEntries((settings.data ?? []).map((s) => [s.key, s.value]))
  const band = (setting.weight_band_kg as [number, number]) ?? [65, 70]

  // ---------- Body ----------
  const rows = body.data ?? []
  const byDay = (key: 'weight_kg' | 'body_fat_pct' | 'waist_cm') => {
    const m = new Map<string, number[]>()
    for (const r of rows) {
      if (r[key] == null) continue
      const d = localDate(new Date(r.measured_at))
      m.set(d, [...(m.get(d) ?? []), Number(r[key])])
    }
    return m
  }
  const weightDays = byDay('weight_kg')
  const fatDays = byDay('body_fat_pct')
  const waistDays = byDay('waist_cm')
  const chartFrom = addDays(today, -(rangeDays - 1))
  const span = days(chartFrom, today)
  const daily = (m: Map<string, number[]>): Point[] => span.map((d) => ({ date: d, value: r1(avg(m.get(d) ?? [])) }))
  // 7-day average: mean of readings in the 7 days ending that day.
  const rolling = (m: Map<string, number[]>): Point[] => span.map((d) => {
    const vals = days(addDays(d, -6), d).flatMap((x) => m.get(x) ?? [])
    return { date: d, value: m.has(d) || vals.length >= 2 ? r1(avg(vals)) : null }
  })

  // Recomp check: last 7 days against the 7 days four weeks earlier.
  const windowAvg = (m: Map<string, number[]>, end: string) => avg(days(addDays(end, -6), end).flatMap((d) => m.get(d) ?? []))
  const wNow = windowAvg(weightDays, today), wThen = windowAvg(weightDays, addDays(today, -28))
  const fNow = windowAvg(fatDays, today), fThen = windowAvg(fatDays, addDays(today, -28))
  const recomp = wNow != null && wThen != null && fNow != null && fThen != null ? (() => {
    const fatNow = wNow * fNow / 100, fatThen = wThen * fThen / 100
    return {
      weight: r1(wNow)!, weightChange: r1(wNow - wThen)!,
      fatPct: r1(fNow)!, fatPctChange: r1(fNow - fThen)!,
      fatMassChange: r1(fatNow - fatThen)!, leanChange: r1((wNow - fatNow) - (wThen - fatThen))!,
    }
  })() : null

  // ---------- Food (last 28 days) ----------
  const foodDays = days(foodFrom, today)
  const food = foodDays.map((d) => {
    const ms = (meals.data ?? []).filter((m) => localDate(new Date(m.eaten_at)) === d)
    const t = targets.get(d)
    return {
      date: d, logged: ms.length > 0,
      kcal: Math.round(ms.reduce((a, m) => a + Number(m.kcal), 0)),
      protein: Math.round(ms.reduce((a, m) => a + Number(m.protein_g), 0)),
      kcalTarget: t?.kcal ?? null, proteinTarget: t?.protein_g ?? null,
    }
  })
  const logged = food.filter((f) => f.logged && f.date !== today)
  const foodStats = {
    loggedDays: logged.length, totalDays: foodDays.length - 1,
    avgKcal: avg(logged.map((f) => f.kcal)), avgKcalTarget: avg(logged.map((f) => f.kcalTarget ?? 0).filter(Boolean)),
    proteinHit: logged.filter((f) => f.proteinTarget && f.protein >= f.proteinTarget * 0.95).length,
    avgProtein: avg(logged.map((f) => f.protein)),
  }

  // ---------- Training (8 weeks) ----------
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(weeksFrom, i * 7))
  const inWeek = (iso: string, w: string) => { const d = localDate(new Date(iso)); return d >= w && d < addDays(w, 7) }
  type LiftRow = { sets: number | null; activities: { start_time: string } | null }
  const liftRows = (lifts.data ?? []) as unknown as LiftRow[]
  const training = weeks.map((w) => ({
    weekStart: w,
    sets: liftRows.filter((r) => r.activities && inWeek(r.activities.start_time, w)).reduce((a, r) => a + (r.sets ?? 1), 0),
    km: r1((runs.data ?? []).filter((r) => inWeek(r.start_time, w)).reduce((a, r) => a + Number(r.distance_m ?? 0) / 1000, 0))!,
  }))

  // ---------- Recovery (28 nights) ----------
  const h = new Map((health.data ?? []).map((r) => [r.date, r]))
  const recovery = foodDays.map((d) => {
    const r = h.get(d)
    return {
      date: d,
      hrv: r?.hrv_overnight_ms != null ? Number(r.hrv_overnight_ms) : null,
      low: r?.hrv_baseline_low != null ? Number(r.hrv_baseline_low) : null,
      high: r?.hrv_baseline_high != null ? Number(r.hrv_baseline_high) : null,
      sleepH: r?.sleep_seconds ? Math.round((r.sleep_seconds / 3600) * 10) / 10 : null,
    }
  })

  return {
    today, band, rangeDays,
    weight: { daily: daily(weightDays), avg7: rolling(weightDays) },
    fat: rolling(fatDays), waist: daily(waistDays).filter((p) => p.value != null),
    latest: {
      weight: r1(windowAvg(weightDays, today)), fat: r1(windowAvg(fatDays, today)),
      waist: [...waistDays.entries()].at(-1)?.[1].at(-1) ?? null,
      waistDate: [...waistDays.keys()].at(-1) ?? null,
    },
    recomp, food, foodStats, training, recovery,
  }
}
