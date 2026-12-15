import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { bearerMatches } from '@/lib/auth'
import { env } from '@/lib/env'

export const dynamic = 'force-dynamic'

// Weigh-in endpoint for the iOS Shortcut. POST with header  Authorization: Bearer <INGEST_SECRET>
//
// Batch (recommended: sends everything the app doesn't have yet, no loops in the Shortcut):
//   { "weights": <Weight samples' Value>, "weight_dates": <their Start Date, ISO 8601>,
//     "fats": <Body Fat samples' Value>, "fat_dates": <their Start Date, ISO 8601> }
//   Each field may be a JSON array or text with one value per line (how Shortcuts
//   writes a list into a Text field). Readings already saved are skipped.
//
// Single (older Shortcut): { "weight_kg": 68.2, "body_fat_pct": 17.4, "bmi": 23.6, "measured_at": "2026-11-28T07:12:00+08:00" }
//   measured_at is optional (defaults to now).
//
// Shortcuts may send numbers as text with units ("68.2 kg", "17.4 %"); both are accepted.

type Admin = ReturnType<typeof createAdminClient>
type Result = 'added' | 'merged' | 'skipped'

function parseNumber(v: unknown): number | null {
  if (v == null) return null
  const match = String(v).replace(',', '.').match(/-?\d+(\.\d+)?/)
  return match ? Number(match[0]) : null
}

// Apple Health can hand over body fat as a fraction (0.174) instead of 17.4.
const fatPct = (v: number | null) => (v != null && v > 0 && v < 1 ? Math.round(v * 1000) / 10 : v)

// Returns an ISO string, or null when the date can't be read (e.g. "7 Dec 2026
// at 8:12 AM" with no time zone). Saving that as "now" would put a past reading
// on the wrong day, so it's refused instead.
function parseIso(v: unknown): string | null {
  const text = String(v ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(text)) return null
  const d = new Date(text)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

// A list from Shortcuts: a JSON array, or text with one item per line.
function list(v: unknown): string[] {
  if (v == null || v === '') return []
  if (Array.isArray(v)) return v.map(String)
  return String(v).split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
}

const same = (a: unknown, b: number | null) => b == null || (a != null && Math.abs(Number(a) - b) < 0.05)

// Save one reading unless we already have it. Weight and body fat arrive as
// separate samples a few seconds apart, so a reading within 2 minutes of a
// saved one is the same weigh-in and fills in its gaps.
async function saveReading(admin: Admin, r: { weight: number | null; fat: number | null; bmi: number | null; at: string; source: string }): Promise<Result> {
  const t = new Date(r.at).getTime()
  const iso = (ms: number) => new Date(ms).toISOString()

  const { data: near } = await admin.from('body_measurements')
    .select('id,weight_kg,body_fat_pct,bmi').eq('source', r.source)
    .gte('measured_at', iso(t - 120_000)).lte('measured_at', iso(t + 120_000))
    .limit(1).maybeSingle()
  if (near) {
    const patch: Record<string, number> = {}
    if (r.weight != null && near.weight_kg == null) patch.weight_kg = r.weight
    if (r.fat != null && near.body_fat_pct == null) patch.body_fat_pct = r.fat
    if (r.bmi != null && near.bmi == null) patch.bmi = r.bmi
    if (!Object.keys(patch).length) return 'skipped'
    const { error } = await admin.from('body_measurements').update(patch).eq('id', near.id)
    if (error) throw new Error(error.message)
    return 'merged'
  }

  // Same values within 20 hours: a reading an older Shortcut saved with its
  // run time instead of the weigh-in time.
  const { data: nearby } = await admin.from('body_measurements')
    .select('weight_kg,body_fat_pct').eq('source', r.source)
    .gte('measured_at', iso(t - 20 * 3600e3)).lte('measured_at', iso(t + 20 * 3600e3))
  if ((nearby ?? []).some((x) => same(x.weight_kg, r.weight) && same(x.body_fat_pct, r.fat))) return 'skipped'

  const { error } = await admin.from('body_measurements').upsert(
    { measured_at: r.at, source: r.source, weight_kg: r.weight, body_fat_pct: r.fat, bmi: r.bmi },
    { onConflict: 'source,measured_at', ignoreDuplicates: true },
  )
  if (error) throw new Error(error.message)
  return 'added'
}

export async function POST(request: Request) {
  if (!bearerMatches(request, env.ingestSecret())) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Body must be JSON' }, { status: 400 })
  }
  const source = String(body.source ?? 'xiaomi')
  const admin = createAdminClient()

  // ---- Batch: everything from the last few days; the app keeps what's new ----
  if (body.weights != null || body.fats != null) {
    const pairs = (values: unknown, dates: unknown) => {
      const v = list(values), d = list(dates)
      return { v, d, ok: v.length === d.length }
    }
    const w = pairs(body.weights, body.weight_dates)
    const f = pairs(body.fats, body.fat_dates)
    if (!w.ok || !f.ok) {
      return NextResponse.json({
        error: 'Each value needs its date: weights and weight_dates (and fats and fat_dates) must have the same number of lines',
        received: { weights: w.v.length, weight_dates: w.d.length, fats: f.v.length, fat_dates: f.d.length },
      }, { status: 400 })
    }
    const readings: { weight: number | null; fat: number | null; at: string }[] = []
    const bad: string[] = []
    w.v.forEach((v, i) => {
      const at = parseIso(w.d[i]); const weight = parseNumber(v)
      if (!at || weight == null || weight < 30 || weight > 200) bad.push(`${v} @ ${w.d[i]}`)
      else readings.push({ weight, fat: null, at })
    })
    f.v.forEach((v, i) => {
      const at = parseIso(f.d[i]); const fat = fatPct(parseNumber(v))
      if (!at || fat == null || fat <= 0 || fat > 70) bad.push(`${v} @ ${f.d[i]}`)
      else readings.push({ weight: null, fat, at })
    })
    if (!readings.length) {
      return NextResponse.json({
        error: bad.length ? 'None of the readings could be read. Set the date fields to ISO 8601 with time.' : 'No readings sent',
        received: bad.slice(0, 3),
      }, { status: 400 })
    }
    // Oldest first, weights before body fat at the same moment, so fat merges into its weigh-in.
    readings.sort((a, b) => a.at.localeCompare(b.at) || (a.weight != null ? -1 : 1))
    const counts = { added: 0, merged: 0, skipped: 0 }
    try {
      for (const r of readings) counts[await saveReading(admin, { ...r, bmi: null, source })]++
    } catch (err) {
      return NextResponse.json({ error: (err as Error).message, ...counts }, { status: 500 })
    }
    return NextResponse.json({
      ok: true, ...counts,
      ...(bad.length ? { unreadable: bad.slice(0, 3) } : {}),
      summary: counts.added + counts.merged ? `Added ${counts.added + counts.merged} new reading${counts.added + counts.merged === 1 ? '' : 's'}` : 'Already up to date',
    })
  }

  // ---- Single reading (older Shortcut) ----
  const weight = parseNumber(body.weight_kg)
  const fat = fatPct(parseNumber(body.body_fat_pct))
  const bmi = parseNumber(body.bmi)
  if (weight == null && fat == null) {
    const got = (v: unknown) => (v == null || v === '' ? 'nothing' : JSON.stringify(v).slice(0, 60))
    return NextResponse.json({
      error: 'Need weight_kg or body_fat_pct (or weights and weight_dates)',
      received: { weight_kg: got(body.weight_kg), body_fat_pct: got(body.body_fat_pct) },
    }, { status: 400 })
  }
  if (weight != null && (weight < 30 || weight > 200)) {
    return NextResponse.json({ error: `weight_kg ${weight} looks wrong` }, { status: 400 })
  }
  const hasTime = body.measured_at != null && body.measured_at !== ''
  const at = hasTime ? parseIso(body.measured_at) : new Date().toISOString()
  if (!at) {
    return NextResponse.json({
      error: 'measured_at must be an ISO 8601 date, like 2026-12-07T08:12:00+08:00',
      received: { measured_at: String(body.measured_at).slice(0, 60) },
    }, { status: 400 })
  }

  // Without a time we can't tell a new weigh-in from yesterday's reading sent
  // again (the Shortcut runs whenever Xiaomi Home closes). If it matches the
  // latest saved reading exactly, skip it.
  if (!hasTime) {
    const { data: latest } = await admin.from('body_measurements')
      .select('weight_kg,body_fat_pct').eq('source', source)
      .order('measured_at', { ascending: false }).limit(1).maybeSingle()
    const eq = (a: unknown, b: number | null) => (a == null && b == null) || (a != null && b != null && Math.abs(Number(a) - b) < 0.05)
    if (latest && eq(latest.weight_kg, weight) && eq(latest.body_fat_pct, fat)) {
      return NextResponse.json({ ok: true, duplicate: true, saved: null })
    }
  }

  try {
    const result = await saveReading(admin, { weight, fat, bmi, at, source })
    return NextResponse.json({ ok: true, result, duplicate: result === 'skipped' })
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
