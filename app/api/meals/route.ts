import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isOwnerSession } from '@/lib/auth'
import type { MealItem } from '@/lib/food-ai'
import { getDayTargets } from '@/lib/today'
import { addDays, dayStartIso, localDate } from '@/lib/dates'

export const dynamic = 'force-dynamic'

type SaveBody = {
  title?: string
  description?: string
  eatenAt?: string
  photoPath?: string | null
  provider?: string
  confidence?: string
  aiRaw?: string
  items?: MealItem[]
  saveAsFrequent?: boolean
  savedMealId?: string
  copyMealId?: string
}

// What's eaten and what's left for the day the meal belongs to, so the app
// can say "96 g protein left today" right after saving.
async function daySummary(supabase: Awaited<ReturnType<typeof createClient>>, eatenAtIso: string) {
  const date = localDate(new Date(eatenAtIso))
  const [{ data: meals }, { dayType, targets }] = await Promise.all([
    supabase.from('meals').select('kcal,protein_g').gte('eaten_at', dayStartIso(date)).lt('eaten_at', dayStartIso(addDays(date, 1))),
    getDayTargets(supabase, date),
  ])
  const kcal = (meals ?? []).reduce((a, m) => a + Number(m.kcal), 0)
  const protein = (meals ?? []).reduce((a, m) => a + Number(m.protein_g), 0)
  return {
    date, isToday: date === localDate(), dayType,
    kcal: Math.round(kcal), protein: Math.round(protein),
    kcalLeft: targets.kcal != null ? Math.round(targets.kcal - kcal) : null,
    proteinLeft: targets.protein_g != null ? Math.round(targets.protein_g - protein) : null,
  }
}

const sum = (items: MealItem[], key: keyof Omit<MealItem, 'name' | 'grams'>) =>
  Math.round(items.reduce((a, i) => a + Number(i[key] || 0), 0) * 10) / 10

// Save a confirmed meal, or re-log a frequent meal by savedMealId.
export async function POST(request: Request) {
  if (!(await isOwnerSession())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const supabase = await createClient()
  const body = (await request.json()) as SaveBody
  const eatenAt = body.eatenAt ? new Date(body.eatenAt).toISOString() : new Date().toISOString()

  if (body.copyMealId) {
    const { data: src, error } = await supabase.from('meals')
      .select('description,kcal,protein_g,carbs_g,fat_g,meal_items(name,grams,kcal,protein_g,carbs_g,fat_g)')
      .eq('id', body.copyMealId).single()
    if (error || !src) return NextResponse.json({ error: 'Meal not found' }, { status: 404 })
    const { data: meal, error: insertError } = await supabase.from('meals').insert({
      eaten_at: eatenAt, description: src.description, provider: 'copy',
      kcal: src.kcal, protein_g: src.protein_g, carbs_g: src.carbs_g, fat_g: src.fat_g,
    }).select('id').single()
    if (insertError) return NextResponse.json({ error: insertError.message }, { status: 500 })
    const items = (src.meal_items ?? []) as Omit<MealItem, never>[]
    if (items.length) await supabase.from('meal_items').insert(items.map((i) => ({ ...i, meal_id: meal.id })))
    return NextResponse.json({
      ok: true, id: meal.id, name: src.description || 'Meal', kcal: Math.round(Number(src.kcal)), protein: Math.round(Number(src.protein_g)),
      day: await daySummary(supabase, eatenAt),
    })
  }

  if (body.savedMealId) {
    const { data: saved, error } = await supabase.from('saved_meals').select('*').eq('id', body.savedMealId).single()
    if (error || !saved) return NextResponse.json({ error: 'Saved meal not found' }, { status: 404 })
    const { data: meal, error: insertError } = await supabase.from('meals').insert({
      eaten_at: eatenAt, description: saved.name, provider: 'saved',
      kcal: saved.kcal, protein_g: saved.protein_g, carbs_g: saved.carbs_g, fat_g: saved.fat_g,
    }).select('id').single()
    if (insertError) return NextResponse.json({ error: insertError.message }, { status: 500 })
    await supabase.from('meal_items').insert({
      meal_id: meal.id, name: saved.name, kcal: saved.kcal,
      protein_g: saved.protein_g, carbs_g: saved.carbs_g, fat_g: saved.fat_g,
    })
    await supabase.from('saved_meals')
      .update({ use_count: saved.use_count + 1, last_used_at: new Date().toISOString() }).eq('id', saved.id)
    return NextResponse.json({
      ok: true, id: meal.id, name: saved.name, kcal: Math.round(saved.kcal), protein: Math.round(saved.protein_g),
      day: await daySummary(supabase, eatenAt),
    })
  }

  const items = (body.items ?? []).filter((i) => i.name?.trim())
  if (!items.length) return NextResponse.json({ error: 'Add at least one item' }, { status: 400 })
  const totals = {
    kcal: sum(items, 'kcal'), protein_g: sum(items, 'protein_g'),
    carbs_g: sum(items, 'carbs_g'), fat_g: sum(items, 'fat_g'),
  }

  const { data: meal, error } = await supabase.from('meals').insert({
    eaten_at: eatenAt,
    description: body.title || body.description || null,
    photo_path: body.photoPath ?? null,
    provider: body.provider ?? 'manual',
    confidence: body.confidence ?? null,
    ai_raw: body.aiRaw ? { text: body.aiRaw, userText: body.description ?? null } : null,
    ...totals,
  }).select('id').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const { error: itemsError } = await supabase.from('meal_items').insert(
    items.map((i) => ({
      meal_id: meal.id, name: i.name.trim(), grams: i.grams,
      kcal: i.kcal, protein_g: i.protein_g, carbs_g: i.carbs_g, fat_g: i.fat_g,
    })),
  )
  if (itemsError) return NextResponse.json({ error: itemsError.message }, { status: 500 })

  if (body.saveAsFrequent && body.title) {
    await supabase.from('saved_meals').upsert({ name: body.title.trim(), ...totals }, { onConflict: 'name' })
  }
  return NextResponse.json({
    ok: true, id: meal.id, name: body.title || 'Meal', kcal: Math.round(totals.kcal), protein: Math.round(totals.protein_g),
    day: await daySummary(supabase, eatenAt),
  })
}

// Edit a meal's name, time or totals. Changed totals replace the item breakdown
// with one line, since the old items would no longer add up.
export async function PATCH(request: Request) {
  if (!(await isOwnerSession())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const body = (await request.json()) as {
    id?: string; title?: string; eatenAt?: string; kcal?: number; protein_g?: number; carbs_g?: number; fat_g?: number
  }
  if (!body.id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })
  const supabase = await createClient()
  const { data: meal } = await supabase.from('meals').select('kcal,protein_g,carbs_g,fat_g,description,provider').eq('id', body.id).single()
  if (!meal) return NextResponse.json({ error: 'Meal not found' }, { status: 404 })

  const n = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.round(Number(v) * 10) / 10)
  const totals = { kcal: n(body.kcal), protein_g: n(body.protein_g), carbs_g: n(body.carbs_g), fat_g: n(body.fat_g) }
  const totalsChanged = (Object.keys(totals) as (keyof typeof totals)[])
    .some((k) => totals[k] != null && Number(totals[k]) !== Number(meal[k]))
  const update: Record<string, unknown> = {}
  if (body.title?.trim()) update.description = body.title.trim()
  if (body.eatenAt && !Number.isNaN(Date.parse(body.eatenAt))) update.eaten_at = new Date(body.eatenAt).toISOString()
  for (const [k, v] of Object.entries(totals)) if (v != null) update[k] = v
  // Your numbers win: a meal still estimating (or whose estimate failed) becomes a manual one.
  if (meal.provider === 'pending' || meal.provider === 'failed') update.provider = 'manual'

  const { error } = await supabase.from('meals').update(update).eq('id', body.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (totalsChanged || update.provider === 'manual') {
    await supabase.from('meal_items').delete().eq('meal_id', body.id)
    await supabase.from('meal_items').insert({
      meal_id: body.id, name: (update.description as string) ?? meal.description ?? 'Meal',
      kcal: totals.kcal ?? meal.kcal, protein_g: totals.protein_g ?? meal.protein_g,
      carbs_g: totals.carbs_g ?? meal.carbs_g, fat_g: totals.fat_g ?? meal.fat_g,
    })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
  if (!(await isOwnerSession())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const id = new URL(request.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })
  const supabase = await createClient()
  const { data: meal } = await supabase.from('meals').select('photo_path').eq('id', id).single()
  const { error } = await supabase.from('meals').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (meal?.photo_path) await supabase.storage.from('meal-photos').remove([meal.photo_path])
  return NextResponse.json({ ok: true })
}
