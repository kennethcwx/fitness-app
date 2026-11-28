import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isOwnerSession } from '@/lib/auth'
import type { MealItem } from '@/lib/food-ai'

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
}

const sum = (items: MealItem[], key: keyof Omit<MealItem, 'name' | 'grams'>) =>
  Math.round(items.reduce((a, i) => a + Number(i[key] || 0), 0) * 10) / 10

// Save a confirmed meal, or re-log a frequent meal by savedMealId.
export async function POST(request: Request) {
  if (!(await isOwnerSession())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const supabase = await createClient()
  const body = (await request.json()) as SaveBody
  const eatenAt = body.eatenAt ? new Date(body.eatenAt).toISOString() : new Date().toISOString()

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
    return NextResponse.json({ ok: true, id: meal.id })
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
  return NextResponse.json({ ok: true, id: meal.id })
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
