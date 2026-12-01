import type { createClient } from '@/lib/supabase/server'
import { addDays, dayStartIso, localDate, weekStart } from '@/lib/dates'
import { targetsForRange } from '@/lib/diet'

type Db = Awaited<ReturnType<typeof createClient>>

export type View = 'week' | 'month'
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const r1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10)

function days(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}
const monthStart = (d: string) => d.slice(0, 7) + '-01'
function addMonths(d: string, n: number): string {
  const x = new Date(monthStart(d) + 'T00:00:00Z')
  x.setUTCMonth(x.getUTCMonth() + n)
  return x.toISOString().slice(0, 10)
}

// Weekly: the last 12 weeks (Mon–Sun). Monthly: the last 6 calendar months.
// The newest period is the current one, so it's partial.
function periods(view: View, today: string): { start: string; end: string }[] {
  if (view === 'week') {
    const w0 = addDays(weekStart(today), -7 * 11)
    return Array.from({ length: 12 }, (_, i) => ({ start: addDays(w0, i * 7), end: addDays(w0, i * 7 + 6) }))
  }
  const m0 = addMonths(today, -5)
  return Array.from({ length: 6 }, (_, i) => ({ start: addMonths(m0, i), end: addDays(addMonths(m0, i + 1), -1) }))
}

export async function getTrends(supabase: Db, view: View = 'week') {
  const today = localDate()
  const ps = periods(view, today)
  const from = ps[0].start < addDays(today, -41) ? ps[0].start : addDays(today, -41) // recomp needs ~6 weeks

  const [body, meals, targets, health, lifts, runs, settings] = await Promise.all([
    supabase.from('body_measurements').select('measured_at,weight_kg,body_fat_pct,waist_cm')
      .gte('measured_at', dayStartIso(from)).order('measured_at'),
    supabase.from('meals').select('eaten_at,kcal,protein_g').gte('eaten_at', dayStartIso(ps[0].start)),
    targetsForRange(supabase, ps[0].start, today),
    supabase.from('daily_health').select('date,sleep_seconds,hrv_overnight_ms,hrv_baseline_low,hrv_baseline_high')
      .gte('date', ps[0].start).order('date'),
    supabase.from('lift_sets').select('sets,activities!inner(start_time)').gte('activities.start_time', dayStartIso(ps[0].start)),
    supabase.from('activities').select('start_time,distance_m').ilike('activity_type', '%run%').gte('start_time', dayStartIso(ps[0].start)),
    supabase.from('settings').select('key,value').in('key', ['weight_band_kg']),
  ])
  const setting = Object.fromEntries((settings.data ?? []).map((s) => [s.key, s.value]))
  const band = (setting.weight_band_kg as [number, number]) ?? [65, 70]

  // ---------- Body: readings by day ----------
  const byDay = (key: 'weight_kg' | 'body_fat_pct' | 'waist_cm') => {
    const m = new Map<string, number[]>()
    for (const r of body.data ?? []) {
      if (r[key] == null) continue
      const d = localDate(new Date(r.measured_at))
      m.set(d, [...(m.get(d) ?? []), Number(r[key])])
    }
    return m
  }
  const weightDays = byDay('weight_kg')
  const fatDays = byDay('body_fat_pct')
  const waistDays = byDay('waist_cm')
  const inPeriod = (m: Map<string, number[]>, p: { start: string; end: string }) =>
    [...m.entries()].filter(([d]) => d >= p.start && d <= p.end).flatMap(([, v]) => v)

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

  // ---------- Per period ----------
  const mealRows = meals.data ?? []
  type LiftRow = { sets: number | null; activities: { start_time: string } | null }
  const liftRows = (lifts.data ?? []) as unknown as LiftRow[]
  const healthRows = health.data ?? []

  const series = ps.map((p) => {
    const span = days(p.start, p.end < today ? p.end : today)
    const loggedDays = span.filter((d) => d !== today).map((d) => {
      const ms = mealRows.filter((m) => localDate(new Date(m.eaten_at)) === d)
      return ms.length ? { d, kcal: ms.reduce((a, m) => a + Number(m.kcal), 0), protein: ms.reduce((a, m) => a + Number(m.protein_g), 0) } : null
    }).filter((x): x is { d: string; kcal: number; protein: number } => !!x)
    const tg = loggedDays.map((x) => targets.get(x.d)).filter(Boolean)
    const inSpan = (iso: string) => { const d = localDate(new Date(iso)); return d >= p.start && d <= p.end }
    const hs = healthRows.filter((h) => h.date >= p.start && h.date <= p.end)
    const num = (xs: unknown[]) => xs.filter((v) => v != null).map(Number)
    const waist = inPeriod(waistDays, p)
    return {
      date: p.start,
      weight: r1(avg(inPeriod(weightDays, p))),
      fat: r1(avg(inPeriod(fatDays, p))),
      waist: waist.length ? r1(waist.at(-1)!) : null,
      loggedDays: loggedDays.length,
      days: span.filter((d) => d !== today).length,
      kcal: loggedDays.length ? Math.round(avg(loggedDays.map((x) => x.kcal))!) : null,
      kcalTarget: tg.length ? Math.round(avg(tg.map((t) => t!.kcal ?? 0))!) : null,
      protein: loggedDays.length ? Math.round(avg(loggedDays.map((x) => x.protein))!) : null,
      proteinTarget: tg.length ? Math.round(avg(tg.map((t) => t!.protein_g ?? 0))!) : null,
      proteinHit: loggedDays.filter((x) => { const t = targets.get(x.d); return t?.protein_g && x.protein >= t.protein_g * 0.95 }).length,
      sets: liftRows.filter((r) => r.activities && inSpan(r.activities.start_time)).reduce((a, r) => a + (r.sets ?? 1), 0),
      km: r1((runs.data ?? []).filter((r) => inSpan(r.start_time)).reduce((a, r) => a + Number(r.distance_m ?? 0) / 1000, 0))!,
      hrv: r1(avg(num(hs.map((h) => h.hrv_overnight_ms)))),
      hrvLow: r1(avg(num(hs.map((h) => h.hrv_baseline_low)))),
      hrvHigh: r1(avg(num(hs.map((h) => h.hrv_baseline_high)))),
      sleepH: r1(avg(num(hs.map((h) => h.sleep_seconds)).map((s) => s / 3600))),
    }
  })

  const done = series.slice(0, -1) // completed periods only, for the summary lines
  const totalLogged = done.reduce((a, p) => a + p.loggedDays, 0)
  return {
    today, band, view, series,
    latest: {
      weight: r1(windowAvg(weightDays, today)), fat: r1(windowAvg(fatDays, today)),
      waist: [...waistDays.values()].at(-1)?.at(-1) ?? null,
    },
    recomp,
    foodStats: {
      loggedDays: totalLogged,
      totalDays: done.reduce((a, p) => a + p.days, 0),
      proteinHit: done.reduce((a, p) => a + p.proteinHit, 0),
      avgKcal: avg(done.filter((p) => p.kcal != null).map((p) => p.kcal!)),
      avgKcalTarget: avg(done.filter((p) => p.kcalTarget != null).map((p) => p.kcalTarget!)),
    },
  }
}

// Daily weight for the Body screen: each day's reading, the 7-day average,
// and the latest averages for the stat tiles.
export async function getBodyRecent(supabase: Db, span = 30) {
  const today = localDate()
  const from = addDays(today, -(span + 6))
  const [{ data }, { data: band }] = await Promise.all([
    supabase.from('body_measurements').select('measured_at,weight_kg,body_fat_pct,waist_cm').gte('measured_at', dayStartIso(from)).order('measured_at'),
    supabase.from('settings').select('value').eq('key', 'weight_band_kg').maybeSingle(),
  ])
  const by = (key: 'weight_kg' | 'body_fat_pct' | 'waist_cm') => {
    const m = new Map<string, number[]>()
    for (const r of data ?? []) if (r[key] != null) { const d = localDate(new Date(r.measured_at)); m.set(d, [...(m.get(d) ?? []), Number(r[key])]) }
    return m
  }
  const w = by('weight_kg'), f = by('body_fat_pct'), waist = by('waist_cm')
  const last7 = (m: Map<string, number[]>, end: string) => avg(days(addDays(end, -6), end).flatMap((d) => m.get(d) ?? []))
  const chart = days(addDays(today, -(span - 1)), today).map((d) => ({
    date: d,
    value: w.has(d) || days(addDays(d, -6), d).filter((x) => w.has(x)).length >= 2 ? r1(last7(w, d)) : null,
    dot: r1(avg(w.get(d) ?? [])),
  }))
  return {
    band: (band?.value as [number, number]) ?? [65, 70],
    chart,
    latest: { weight: r1(last7(w, today)), fat: r1(last7(f, today)), waist: [...waist.values()].at(-1)?.at(-1) ?? null },
  }
}
