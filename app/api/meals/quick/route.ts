import { randomUUID } from 'node:crypto'
import { NextResponse, after } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isOwnerSession } from '@/lib/auth'
import { estimateMeal } from '@/lib/food-ai'
import { localDate } from '@/lib/dates'

export const dynamic = 'force-dynamic'
// The response goes back in about a second; the AI keeps working after it.
export const maxDuration = 60

const round1 = (n: number) => Math.round(n * 10) / 10

// Snap and go. POST multipart form: photo (optional), text (optional), eatenAt (ISO).
// Saves the meal straight away as "estimating" (provider = 'pending') and
// returns its id. The AI estimate runs after the response and fills the meal
// in; if every model fails, the meal is marked 'failed' so Diet can ask you
// for the numbers.
export async function POST(request: Request) {
  if (!(await isOwnerSession())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const form = await request.formData()
  const text = String(form.get('text') ?? '').trim().slice(0, 500)
  const photo = form.get('photo')
  const eatenAtRaw = String(form.get('eatenAt') ?? '')
  const eatenAt = eatenAtRaw && !Number.isNaN(Date.parse(eatenAtRaw)) ? new Date(eatenAtRaw).toISOString() : new Date().toISOString()

  let bytes: Buffer | null = null
  let mimeType = 'image/jpeg'
  if (photo instanceof File && photo.size > 0) {
    if (photo.size > 4_000_000) return NextResponse.json({ error: 'Photo is too large.' }, { status: 413 })
    bytes = Buffer.from(await photo.arrayBuffer())
    mimeType = photo.type || 'image/jpeg'
  }
  if (!bytes && !text) return NextResponse.json({ error: 'Add a photo or describe what you ate.' }, { status: 400 })

  const supabase = await createClient()
  let photoPath: string | null = null
  if (bytes) {
    photoPath = `${localDate().slice(0, 7)}/${randomUUID()}.jpg`
    const { error } = await supabase.storage.from('meal-photos').upload(photoPath, bytes, { contentType: mimeType })
    if (error) photoPath = null // the estimate still works without a stored photo
  }

  const { data: meal, error } = await supabase.from('meals').insert({
    eaten_at: eatenAt,
    description: text || null,
    photo_path: photoPath,
    provider: 'pending',
  }).select('id').single()
  if (error || !meal) return NextResponse.json({ error: error?.message ?? 'The meal wasn’t saved. Try again.' }, { status: 500 })

  const imageBase64 = bytes?.toString('base64')
  after(async () => {
    // Cookies aren't available after the response, so the background work uses the server key.
    const admin = createAdminClient()
    try {
      const { provider, estimate, raw } = await estimateMeal({ imageBase64, mimeType: bytes ? mimeType : undefined, text: text || undefined })
      const items = estimate.items.filter((i) => i.name?.trim())
      const sum = (k: 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g') => round1(items.reduce((a, i) => a + Number(i[k] || 0), 0))
      // Only fill it in if it's still waiting (you may have deleted or edited it meanwhile).
      const { data: updated } = await admin.from('meals').update({
        description: estimate.title || text || 'Meal',
        provider,
        confidence: estimate.confidence,
        ai_raw: { text: raw, userText: text || null, notes: estimate.notes },
        kcal: sum('kcal'), protein_g: sum('protein_g'), carbs_g: sum('carbs_g'), fat_g: sum('fat_g'),
      }).eq('id', meal.id).eq('provider', 'pending').select('id')
      if (updated?.length && items.length) {
        await admin.from('meal_items').insert(items.map((i) => ({
          meal_id: meal.id, name: i.name.trim(), grams: i.grams ?? null,
          kcal: Number(i.kcal) || 0, protein_g: Number(i.protein_g) || 0, carbs_g: Number(i.carbs_g) || 0, fat_g: Number(i.fat_g) || 0,
        })))
      }
    } catch (err) {
      await admin.from('meals').update({ provider: 'failed', ai_raw: { error: (err as Error).message, userText: text || null } })
        .eq('id', meal.id).eq('provider', 'pending')
    }
  })

  return NextResponse.json({ ok: true, id: meal.id, eatenAt })
}
