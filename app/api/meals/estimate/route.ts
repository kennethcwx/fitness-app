import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isOwnerSession } from '@/lib/auth'
import { EstimateUnavailable, estimateMeal } from '@/lib/food-ai'
import { localDate } from '@/lib/dates'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// POST multipart form: photo (optional image file), text (optional).
// Stores the photo in the private meal-photos bucket and returns the AI estimate.
// Nothing is saved as a meal until the user confirms it.
export async function POST(request: Request) {
  if (!(await isOwnerSession())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const form = await request.formData()
  const text = String(form.get('text') ?? '').trim().slice(0, 500)
  const photo = form.get('photo')

  let imageBase64: string | undefined
  let mimeType: string | undefined
  let photoPath: string | null = null
  let upload: Promise<void> = Promise.resolve()

  if (photo instanceof File && photo.size > 0) {
    if (photo.size > 4_000_000) return NextResponse.json({ error: 'Photo is too large.' }, { status: 413 })
    const bytes = Buffer.from(await photo.arrayBuffer())
    imageBase64 = bytes.toString('base64')
    mimeType = photo.type || 'image/jpeg'

    photoPath = `${localDate().slice(0, 7)}/${randomUUID()}.jpg`
    const supabase = await createClient()
    upload = supabase.storage.from('meal-photos').upload(photoPath, bytes, { contentType: mimeType })
      .then(({ error }) => { if (error) photoPath = null }) // the estimate still works without a stored photo
  }

  try {
    // Store the photo while the AI works, rather than one after the other.
    const [result] = await Promise.all([estimateMeal({ imageBase64, mimeType, text: text || undefined }), upload])
    return NextResponse.json({ ...result, photoPath, text })
  } catch (err) {
    await upload
    if (err instanceof EstimateUnavailable) {
      return NextResponse.json({
        error: 'The food AI is busy right now. Try again in a minute, or enter the numbers yourself.',
        busy: true, photoPath, text,
      }, { status: 503 })
    }
    return NextResponse.json({ error: (err as Error).message, photoPath, text }, { status: 502 })
  }
}
