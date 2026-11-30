import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays, dayStartIso, localDate, weekStart } from '@/lib/dates'
import { EXERCISE_OPTIONS, MUSCLE_GROUPS, exerciseByKey, type MuscleGroup } from '@/lib/muscles'

// ---------- Muscle freshness ----------

export type Freshness = 'recent' | 'recovering' | 'fresh'
export type MuscleStatus = {
  group: MuscleGroup; lastTrained: string | null; hoursSince: number | null; sets7d: number; status: Freshness
  exercises: string[] // named exercises that hit this muscle in the last 7 days, most sets first
}

export type SessionExercise = { name: string; sets: number; reps: number; weight: number | null; gain: number | null; labelled: boolean }
export type Unnamed = {
  sets: number; repsPerSet: number | null; maxWeight: number | null
  labels: { key: string; name: string; sets: number }[]
  guess: { key: string; name: string; why: string } | null
  split: { key: string; name: string; sets: number }[] // suggested spread over your usual exercises
}
export type RecentSession = {
  id: string; start: string; exercises: SessionExercise[]; muscles: MuscleGroup[]; totalSets: number; unnamedSets: number
  unnamed: Unnamed | null
  type: string | null // e.g. "Push + legs"
  durationS: number | null; kcal: number | null; volumeKg: number | null
}
export type ExercisePick = { key: string; name: string }

const SPLITS: { name: string; groups: MuscleGroup[] }[] = [
  { name: 'Push', groups: ['chest', 'shoulders', 'triceps'] },
  { name: 'Pull', groups: ['back', 'biceps'] },
  { name: 'Legs', groups: ['quads', 'hamstrings', 'glutes'] },
]

type LiftRow = {
  muscle_groups: string[]
  sets: number | null
  category: string | null
  exercise: string | null
  weight_kg: number | null
  reps: number | null
  activity_id: string
  set_index: number
  volume_kg: number | null
  activities: { start_time: string; name: string | null; duration_s: number | null; calories: number | null } | null
  labelled?: boolean
}

type LiftLabels = Record<string, { key: string; sets: number }[]>
const isUnknown = (r: LiftRow) => !r.category || r.category === 'UNKNOWN'

// Swap Garmin's Unknown group for the names given in the app, while Garmin still says Unknown.
function applyLabels(rows: LiftRow[], labels: LiftLabels): LiftRow[] {
  const out: LiftRow[] = []
  for (const r of rows) {
    const ls = labels[r.activity_id]
    if (!ls?.length || !isUnknown(r)) { out.push(r); continue }
    const total = r.sets ?? 1
    let left = total
    for (const l of ls) {
      const ex = exerciseByKey(l.key)
      const n = Math.min(l.sets, left)
      if (!ex || n <= 0) continue
      left -= n
      out.push({ ...r, category: ex.key, exercise: ex.name, muscle_groups: ex.muscles, sets: n,
        reps: r.reps != null ? Math.round((r.reps * n) / total) : null, weight_kg: null, labelled: true })
    }
    if (left > 0) out.push({ ...r, sets: left, reps: r.reps != null ? Math.round((r.reps * left) / total) : null })
  }
  return out
}

export async function getMuscleData(db: SupabaseClient, sessionLimit = 4) {
  const since = new Date(Date.now() - 21 * 86_400_000).toISOString()
  const [{ data }, { data: labelRow }] = await Promise.all([
    db.from('lift_sets')
      .select('muscle_groups,sets,category,exercise,weight_kg,reps,set_index,volume_kg,activity_id,activities!inner(start_time,name,duration_s,calories)')
      .gte('activities.start_time', since),
    db.from('settings').select('value').eq('key', 'lift_labels').maybeSingle(),
  ])
  const labels = (labelRow?.value as LiftLabels) ?? {}
  const garminRows = (data ?? []) as unknown as LiftRow[]
  const rows = applyLabels(garminRows, labels)

  // Your exercises, from Garmin-named sets, most used first: the quick picks when naming sets.
  const named = garminRows.filter((r) => !isUnknown(r) && r.exercise)
  const optionByName = new Map(EXERCISE_OPTIONS.map((o) => [o.name, o]))
  const useCount = new Map<string, number>()
  for (const r of named) if (optionByName.has(r.exercise!)) useCount.set(r.exercise!, (useCount.get(r.exercise!) ?? 0) + (r.sets ?? 1))
  const yourExercises: ExercisePick[] = [...useCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([n]) => ({ key: optionByName.get(n)!.key, name: n }))
  const history = [...useCount.keys()].map((name) => {
    const rs = named.filter((r) => r.exercise === name)
    const w = Math.max(...rs.map((r) => Number(r.weight_kg ?? 0)))
    const rps = rs.reduce((a, r) => a + (r.reps ?? 0), 0) / Math.max(1, rs.reduce((a, r) => a + (r.sets ?? 1), 0))
    return { opt: optionByName.get(name)!, w, rps }
  })

  const now = Date.now()
  const weekAgo = now - 7 * 86_400_000
  const statuses: MuscleStatus[] = MUSCLE_GROUPS.map((group) => {
    const hits = rows.filter((r) => r.muscle_groups?.includes(group) && r.activities)
    const last = hits.map((r) => r.activities!.start_time).sort().at(-1) ?? null
    const hoursSince = last ? (now - new Date(last).getTime()) / 3_600_000 : null
    const sets7d = hits.filter((r) => new Date(r.activities!.start_time).getTime() >= weekAgo).reduce((a, r) => a + (r.sets ?? 1), 0)
    const status: Freshness = hoursSince == null || hoursSince >= 72 ? 'fresh' : hoursSince >= 48 ? 'recovering' : 'recent'
    const bySets = new Map<string, number>()
    for (const r of hits) {
      if (!r.exercise || new Date(r.activities!.start_time).getTime() < weekAgo) continue
      bySets.set(r.exercise, (bySets.get(r.exercise) ?? 0) + (r.sets ?? 1))
    }
    const exercises = [...bySets.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n)
    return { group, lastTrained: last, hoursSince, sets7d, status, exercises }
  })

  // Suggest the split whose least-rested muscle has rested longest.
  const rest = (g: MuscleGroup) => statuses.find((s) => s.group === g)!.hoursSince ?? 999
  const scored = SPLITS.map((s) => ({
    ...s,
    minRest: Math.min(...s.groups.map(rest)),
    sets7d: s.groups.reduce((a, g) => a + statuses.find((x) => x.group === g)!.sets7d, 0),
  })).sort((a, b) => b.minRest - a.minRest || a.sets7d - b.sets7d)
  const suggestion = scored[0]

  const weekRows = rows.filter((r) => r.activities && new Date(r.activities.start_time).getTime() >= weekAgo)
  const unknownSets = weekRows.filter((r) => !r.muscle_groups?.length).reduce((a, r) => a + (r.sets ?? 1), 0)
  const totalSets = weekRows.reduce((a, r) => a + (r.sets ?? 1), 0)

  // Recent sessions with their heaviest named exercises.
  const sessions = new Map<string, { start: string; name: string | null; items: LiftRow[] }>()
  for (const r of rows) {
    if (!r.activities) continue
    const s = sessions.get(r.activity_id) ?? { start: r.activities.start_time, name: r.activities.name, items: [] }
    s.items.push(r)
    sessions.set(r.activity_id, s)
  }
  // Newest first; "heavier" compares with the most recent earlier session that had the same exercise.
  const ordered = [...sessions.entries()].sort((a, b) => b[1].start.localeCompare(a[1].start))
  const recentSessions: RecentSession[] = ordered.slice(0, sessionLimit).map(([id, s]) => {
    // In the order Garmin recorded them, which is the order you did them.
    const namedItems = s.items.filter((i) => !isUnknown(i) && i.exercise).sort((a, b) => a.set_index - b.set_index)
    const exercises = namedItems.map((i) => {
      // Gain only when it beats your best for that exercise in every earlier session in the window.
      const earlier = ordered.filter(([, o]) => o.start < s.start).flatMap(([, o]) => o.items)
        .filter((x) => x.exercise === i.exercise && x.weight_kg != null).map((x) => Number(x.weight_kg))
      const best = earlier.length ? Math.max(...earlier) : null
      const w = i.weight_kg != null ? Number(i.weight_kg) : null
      return {
        name: i.exercise!,
        sets: i.sets ?? 1,
        reps: i.sets ? Math.round((i.reps ?? 0) / i.sets) : (i.reps ?? 0),
        weight: w,
        gain: best != null && w != null && w > best ? Math.round((w - best) * 10) / 10 : null,
        labelled: !!i.labelled,
      }
    })
    const muscles = [...new Set(s.items.flatMap((i) => i.muscle_groups ?? []))] as MuscleGroup[]

    // What's still unnamed, what you've named, and a best guess for the rest.
    const garminUnknown = garminRows.filter((r) => r.activity_id === id && isUnknown(r))
    const rest = s.items.filter((i) => isUnknown(i))
    let unnamed: Unnamed | null = null
    if (garminUnknown.length) {
      const sets = rest.reduce((a, i) => a + (i.sets ?? 1), 0)
      const allSets = garminUnknown.reduce((a, i) => a + (i.sets ?? 1), 0)
      const allReps = garminUnknown.reduce((a, i) => a + (i.reps ?? 0), 0)
      const repsPerSet = allReps ? Math.round(allReps / allSets) : null
      const maxWeight = Math.max(0, ...garminUnknown.map((r) => Number(r.weight_kg ?? 0))) || null
      let guess: Unnamed['guess'] = null
      if (sets > 0 && maxWeight) {
        const ranked = history.map((h) => ({
          h,
          score: Math.abs(maxWeight - h.w) / Math.max(h.w, 1)
            + (repsPerSet ? 0.5 * Math.abs(repsPerSet - h.rps) / Math.max(h.rps, 1) : 0)
            - (h.opt.muscles.some((m) => muscles.includes(m)) ? 0.15 : 0),
        })).sort((a, b) => a.score - b.score)
        const best = ranked[0]
        if (best && best.score < 0.3) guess = { key: best.h.opt.key, name: best.h.opt.name, why: `you usually do it around ${Math.round(best.h.w)} kg` }
      }
      // For a big unnamed block, spread it over your usual exercises not already named in this session.
      const namedHere = new Set(s.items.filter((i) => !isUnknown(i)).map((i) => i.exercise))
      const pool = history.filter((h) => !namedHere.has(h.opt.name) && (!maxWeight || h.w <= maxWeight * 1.15)).slice(0, 3)
      const split = sets >= 6 && pool.length >= 2
        ? pool.map((h, k) => ({ key: h.opt.key, name: h.opt.name, sets: Math.floor(sets / pool.length) + (k < sets % pool.length ? 1 : 0) }))
        : []
      unnamed = {
        sets, repsPerSet, maxWeight, guess, split,
        labels: (labels[id] ?? []).map((l) => ({ key: l.key, name: exerciseByKey(l.key)?.name ?? l.key, sets: l.sets })),
      }
    }
    const act = s.items[0]?.activities
    const splitsHit = SPLITS.filter((sp) => sp.groups.some((g) => muscles.includes(g))).map((sp) => sp.name.toLowerCase())
    const volume = garminRows.filter((r) => r.activity_id === id).reduce((a, r) => a + Number(r.volume_kg ?? 0), 0)
    return {
      id, start: s.start, exercises, muscles, unnamed,
      totalSets: s.items.reduce((a, i) => a + (i.sets ?? 1), 0),
      unnamedSets: rest.reduce((a, i) => a + (i.sets ?? 1), 0),
      type: splitsHit.length ? splitsHit.join(' + ').replace(/^\w/, (c) => c.toUpperCase()) : null,
      durationS: act?.duration_s != null ? Number(act.duration_s) : null,
      kcal: act?.calories != null ? Math.round(Number(act.calories)) : null,
      volumeKg: volume > 0 ? Math.round(volume) : null,
    }
  })

  return { statuses, suggestion, unknownSets, totalSets, recentSessions, yourExercises, sessionCount: ordered.length }
}

// ---------- Running ----------

type RunRow = {
  id: string; start_time: string; name: string | null; distance_m: number | null; duration_s: number | null
  avg_hr: number | null; avg_pace_s_per_km: number | null; raw: Record<string, unknown> | null
}

export type RunSummary = {
  id: string; date: string; name: string | null; km: number; paceSPerKm: number | null; avgHr: number | null
  easyShare: number | null; isEasy: boolean; metresPerBeat: number | null
  zones: number[] // seconds in HR zones 1–5
  est5k: number | null // 5K equivalent of this run's best split
}

function est5kFor(raw: Record<string, unknown>): number | null {
  for (const [key, d] of [['fastestSplit_5000', 5000], ['fastestSplit_1609', 1609], ['fastestSplit_1000', 1000]] as const) {
    const t = Number(raw[key])
    if (t > 0) return Math.round(d === 5000 ? t : riegel(t, d, 5000))
  }
  return null
}

// Riegel: T2 = T1 × (D2 / D1)^1.06
const riegel = (t1: number, d1: number, d2: number) => t1 * Math.pow(d2 / d1, 1.06)

export async function getRunData(db: SupabaseClient) {
  const today = localDate()
  const firstWeek = addDays(weekStart(today), -7 * 9) // 10 weeks including this one
  const [{ data }, { data: vo2 }] = await Promise.all([
    db.from('activities').select('id,start_time,name,distance_m,duration_s,avg_hr,avg_pace_s_per_km,raw')
      .ilike('activity_type', '%run%').gte('start_time', dayStartIso(addDays(today, -84)))
      .order('start_time', { ascending: false }),
    db.from('daily_health').select('date,vo2max').not('vo2max', 'is', null).order('date', { ascending: false }).limit(60),
  ])
  const runs = (data ?? []) as RunRow[]

  const summaries: RunSummary[] = runs.map((r) => {
    const raw = r.raw ?? {}
    const zones = [1, 2, 3, 4, 5].map((z) => Number(raw[`hrTimeInZone_${z}`] ?? 0))
    const zoneTotal = zones.reduce((a, b) => a + b, 0)
    const easyShare = zoneTotal > 0 ? (zones[0] + zones[1]) / zoneTotal : null
    const speedMPerMin = r.distance_m && r.duration_s ? (Number(r.distance_m) / Number(r.duration_s)) * 60 : null
    return {
      id: r.id, date: localDate(new Date(r.start_time)), name: r.name,
      km: Math.round((Number(r.distance_m ?? 0) / 1000) * 10) / 10,
      paceSPerKm: r.avg_pace_s_per_km, avgHr: r.avg_hr,
      easyShare, isEasy: easyShare != null && easyShare >= 0.6,
      metresPerBeat: speedMPerMin && r.avg_hr ? Math.round((speedMPerMin / r.avg_hr) * 100) / 100 : null,
      zones, est5k: est5kFor(raw),
    }
  })

  // Weekly volume, oldest first, split by effort (zones 1–2 easy, 3–5 hard).
  const weeks = Array.from({ length: 10 }, (_, i) => addDays(firstWeek, i * 7))
  const r1 = (n: number) => Math.round(n * 10) / 10
  const weekly = weeks.map((w) => {
    const inWeek = summaries.filter((s) => s.date >= w && s.date < addDays(w, 7))
    const ests = inWeek.map((s) => s.est5k).filter((n): n is number => n != null)
    return {
      weekStart: w,
      km: r1(inWeek.reduce((a, s) => a + s.km, 0)),
      easyKm: r1(inWeek.reduce((a, s) => a + (s.easyShare != null ? s.km * s.easyShare : 0), 0)),
      hardKm: r1(inWeek.reduce((a, s) => a + (s.easyShare != null ? s.km * (1 - s.easyShare) : 0), 0)),
      runs: inWeek.length,
      best5k: ests.length ? Math.min(...ests) : null,
    }
  })
  // A sensible range for this week: within 10% of the last four full weeks.
  const last4 = weekly.slice(-5, -1)
  const avg4 = last4.reduce((a, w) => a + w.km, 0) / last4.length
  const volumeBand = avg4 > 0 ? { low: r1(avg4 * 0.9), high: r1(avg4 * 1.1) } : null
  const lastFull = weekly[weekly.length - 2]
  const prior = weekly.slice(-5, -2)
  const priorAvg = prior.reduce((a, w) => a + w.km, 0) / (prior.length || 1)
  const volumeJump = priorAvg > 0 && lastFull.km > priorAvg * 1.1 ? Math.round((lastFull.km / priorAvg - 1) * 100) : null

  // Race estimates from the best split seen in the last 12 weeks, using the
  // longest distance available (short splits overestimate longer races).
  const bests: { d: number; t: number; date: string }[] = []
  for (const [key, d] of [['fastestSplit_5000', 5000], ['fastestSplit_1609', 1609], ['fastestSplit_1000', 1000]] as const) {
    let best: { t: number; date: string } | null = null
    for (const r of runs) {
      const t = Number((r.raw ?? {})[key])
      if (t > 0 && (!best || t < best.t)) best = { t, date: localDate(new Date(r.start_time)) }
    }
    if (best) bests.push({ d, ...best })
  }
  const basis = bests[0] ?? null
  const estimates = basis ? {
    fiveK: Math.round(basis.d === 5000 ? basis.t : riegel(basis.t, basis.d, 5000)),
    tenK: Math.round(riegel(basis.t, basis.d, 10000)),
    basisDistance: basis.d, basisDate: basis.date,
  } : null

  const vo2Latest = vo2?.[0] ? { value: Number(vo2[0].vo2max), date: vo2[0].date } : null
  const monthAgo = addDays(today, -30)
  const vo2Then = (vo2 ?? []).find((v) => v.date <= monthAgo)
  const easyRuns = summaries.filter((s) => s.isEasy)
  const recent4w = summaries.filter((s) => s.date >= addDays(today, -28))

  return {
    summaries: summaries.slice(0, 8), weekly, volumeBand, volumeJump, estimates, vo2Latest,
    vo2Series: (vo2 ?? []).slice(0, 30).reverse().map((v) => Number(v.vo2max)),
    vo2Change: vo2Latest && vo2Then ? Math.round((vo2Latest.value - Number(vo2Then.vo2max)) * 10) / 10 : null,
    easyRunCount4w: recent4w.filter((s) => s.isEasy).length, runCount4w: recent4w.length,
    easyPaceTrend: easyRuns.slice(0, 6).reverse(),
  }
}

export function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.round(seconds % 60).toString().padStart(2, '0')
  return h ? `${h}:${m.toString().padStart(2, '0')}:${s}` : `${m}:${s}`
}

export function formatPace(sPerKm: number | null): string {
  if (!sPerKm) return '–'
  return `${Math.floor(sPerKm / 60)}:${Math.round(sPerKm % 60).toString().padStart(2, '0')}`
}
