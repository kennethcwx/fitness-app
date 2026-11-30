import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isOwnerSession } from '@/lib/auth'
import { exerciseByKey } from '@/lib/muscles'

export const dynamic = 'force-dynamic'

// Names for Garmin's "Unknown" sets, kept in settings.lift_labels as
// { [activityId]: [{ key, sets }] }. They only apply while Garmin still reports
// the sets as Unknown, so naming them in Garmin later takes over.
export type LiftLabels = Record<string, { key: string; sets: number }[]>

async function load(supabase: Awaited<ReturnType<typeof createClient>>): Promise<LiftLabels> {
  const { data } = await supabase.from('settings').select('value').eq('key', 'lift_labels').maybeSingle()
  return (data?.value as LiftLabels) ?? {}
}

export async function POST(request: Request) {
  if (!(await isOwnerSession())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const { activityId, key, sets } = (await request.json()) as { activityId?: string; key?: string; sets?: number }
  const ex = key ? exerciseByKey(key) : undefined
  if (!activityId || !ex || !sets || sets < 1) return NextResponse.json({ error: 'Pick an exercise and a number of sets' }, { status: 400 })

  const supabase = await createClient()
  const { data: unknown } = await supabase.from('lift_sets').select('sets').eq('activity_id', activityId).eq('category', 'UNKNOWN')
  const available = (unknown ?? []).reduce((a, r) => a + (r.sets ?? 1), 0)
  const labels = await load(supabase)
  const current = labels[activityId] ?? []
  const used = current.reduce((a, l) => a + l.sets, 0)
  if (used + sets > available) return NextResponse.json({ error: `Only ${available - used} unnamed sets left` }, { status: 400 })

  const existing = current.find((l) => l.key === key)
  labels[activityId] = existing ? current.map((l) => (l.key === key ? { ...l, sets: l.sets + sets } : l)) : [...current, { key: ex.key, sets }]
  const { error } = await supabase.from('settings').upsert({ key: 'lift_labels', value: labels })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, name: ex.name, left: available - used - sets })
}

export async function DELETE(request: Request) {
  if (!(await isOwnerSession())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const url = new URL(request.url)
  const activityId = url.searchParams.get('activityId')
  const key = url.searchParams.get('key')
  if (!activityId || !key) return NextResponse.json({ error: 'Missing activityId or key' }, { status: 400 })
  const supabase = await createClient()
  const labels = await load(supabase)
  labels[activityId] = (labels[activityId] ?? []).filter((l) => l.key !== key)
  if (!labels[activityId].length) delete labels[activityId]
  const { error } = await supabase.from('settings').upsert({ key: 'lift_labels', value: labels })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
