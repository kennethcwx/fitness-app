import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { bearerMatches } from '@/lib/auth'
import { env } from '@/lib/env'

export const dynamic = 'force-dynamic'

// Weigh-in endpoint for the iOS Shortcut.
// POST with header  Authorization: Bearer <INGEST_SECRET>
// JSON body: { "weight_kg": 68.2, "body_fat_pct": 17.4, "bmi": 23.6, "measured_at": "2026-11-28T07:12:00+08:00" }
// Shortcuts may send numbers as text with units ("68.2 kg", "17.4 %"); both are accepted.
// measured_at is optional (defaults to now). Sending the same reading twice is ignored.

function parseNumber(v: unknown): number | null {
  if (v == null) return null
  const match = String(v).replace(',', '.').match(/-?\d+(\.\d+)?/)
  return match ? Number(match[0]) : null
}

// Returns an ISO string, or null when the Shortcut sent a date we can't read
// (e.g. "7 Dec 2026 at 8:12 AM" with no time zone). Saving that as "now"
// would put a past reading on the wrong day, so the request is refused instead.
function parseDate(v: unknown): string | null {
  if (v == null || v === '') return new Date().toISOString()
  const text = String(v).trim()
  if (!/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(text)) return null
  const d = new Date(text)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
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

  const weight = parseNumber(body.weight_kg)
  let fat = parseNumber(body.body_fat_pct)
  // Apple Health can hand over body fat as a fraction (0.174) instead of 17.4.
  if (fat != null && fat > 0 && fat < 1) fat = Math.round(fat * 1000) / 10
  const bmi = parseNumber(body.bmi)

  if (weight == null && fat == null) {
    // Echo what arrived so a broken Shortcut is easy to diagnose.
    const got = (v: unknown) => (v == null || v === '' ? 'nothing' : JSON.stringify(v).slice(0, 60))
    return NextResponse.json({
      error: 'Need weight_kg or body_fat_pct',
      received: { weight_kg: got(body.weight_kg), body_fat_pct: got(body.body_fat_pct) },
    }, { status: 400 })
  }
  if (weight != null && (weight < 30 || weight > 200)) {
    return NextResponse.json({ error: `weight_kg ${weight} looks wrong` }, { status: 400 })
  }

  const measuredAt = parseDate(body.measured_at)
  if (!measuredAt) {
    return NextResponse.json({
      error: 'measured_at must be an ISO 8601 date, like 2026-12-07T08:12:00+08:00',
      received: { measured_at: String(body.measured_at).slice(0, 60) },
    }, { status: 400 })
  }

  const row = {
    measured_at: measuredAt,
    source: String(body.source ?? 'xiaomi'),
    weight_kg: weight,
    body_fat_pct: fat,
    bmi,
  }
  const admin = createAdminClient()

  // Skip a reading we already have: same source, same weight and body fat,
  // within 20 hours either side. This also stops a backfill from re-adding a
  // reading the daily Shortcut saved earlier with its run time as the date.
  {
    const t = new Date(row.measured_at).getTime()
    const { data: nearby } = await admin.from('body_measurements')
      .select('weight_kg,body_fat_pct').eq('source', row.source)
      .gte('measured_at', new Date(t - 20 * 3600 * 1000).toISOString())
      .lte('measured_at', new Date(t + 20 * 3600 * 1000).toISOString())
    const same = (a: unknown, b: number | null) => b == null || (a != null && Math.abs(Number(a) - b) < 0.05)
    if ((nearby ?? []).some(r => same(r.weight_kg, weight) && same(r.body_fat_pct, fat))) {
      return NextResponse.json({ ok: true, duplicate: true, saved: null })
    }
  }

  // Without measured_at we can't tell a new weigh-in from yesterday's reading
  // sent again (the Shortcut runs when Xiaomi Home closes, even on days you
  // didn't weigh in). If it exactly matches the latest saved reading, skip it
  // rather than stamping an old reading with today's date.
  if (!body.measured_at) {
    const { data: latest } = await admin.from('body_measurements')
      .select('weight_kg,body_fat_pct').eq('source', row.source)
      .order('measured_at', { ascending: false }).limit(1).maybeSingle()
    const same = (a: unknown, b: number | null) => (a == null && b == null) || (a != null && b != null && Math.abs(Number(a) - b) < 0.05)
    if (latest && same(latest.weight_kg, weight) && same(latest.body_fat_pct, fat)) {
      return NextResponse.json({ ok: true, duplicate: true, saved: null, note: 'Same as your last reading. Add measured_at to the Shortcut so repeats are told apart.' })
    }
  }

  // The Shortcut sends weight and body fat as separate samples. Apple Health
  // can stamp them a few seconds apart, so a reading within 2 minutes of an
  // existing one from the same source is the same weigh-in: fill in its gaps.
  if (body.measured_at) {
    const t = new Date(row.measured_at).getTime()
    const { data: near } = await admin.from('body_measurements')
      .select('id,weight_kg,body_fat_pct,bmi').eq('source', row.source)
      .gte('measured_at', new Date(t - 120_000).toISOString())
      .lte('measured_at', new Date(t + 120_000).toISOString())
      .limit(1).maybeSingle()
    if (near) {
      const patch: Record<string, number> = {}
      if (weight != null && near.weight_kg == null) patch.weight_kg = weight
      if (fat != null && near.body_fat_pct == null) patch.body_fat_pct = fat
      if (bmi != null && near.bmi == null) patch.bmi = bmi
      if (!Object.keys(patch).length) return NextResponse.json({ ok: true, duplicate: true, saved: null })
      const { error } = await admin.from('body_measurements').update(patch).eq('id', near.id)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ ok: true, merged: patch })
    }
  }

  const { error } = await admin
    .from('body_measurements')
    .upsert(row, { onConflict: 'source,measured_at', ignoreDuplicates: true })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, saved: row })
}
