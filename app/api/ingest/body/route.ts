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

function parseDate(v: unknown): string {
  const d = v ? new Date(String(v)) : new Date()
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString()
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
    return NextResponse.json({ error: 'Need weight_kg or body_fat_pct' }, { status: 400 })
  }
  if (weight != null && (weight < 30 || weight > 200)) {
    return NextResponse.json({ error: `weight_kg ${weight} looks wrong` }, { status: 400 })
  }

  const row = {
    measured_at: parseDate(body.measured_at),
    source: String(body.source ?? 'xiaomi'),
    weight_kg: weight,
    body_fat_pct: fat,
    bmi,
  }
  const { error } = await createAdminClient()
    .from('body_measurements')
    .upsert(row, { onConflict: 'source,measured_at', ignoreDuplicates: true })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, saved: row })
}
