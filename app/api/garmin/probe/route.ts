import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isOwnerSession } from '@/lib/auth'
import { garminGet } from '@/lib/garmin'

export const dynamic = 'force-dynamic'
// Since 4 Dec 2026 Garmin's token service answers 500 (empty body) to some
// cloud networks, including AWS Asia regions like Vercel's sin1. US East still
// works, so Garmin calls run there; the rest of the app stays in Singapore.
export const preferredRegion = 'iad1'

// Try any Garmin Personal API path. Signed-in owner only. Every query
// parameter except `path` is passed through to Garmin.
//   /api/garmin/probe?path=/hrv-service/hrv/daily/2026-11-20/2026-11-28
//   /api/garmin/probe?path=/sleep-service/sleep/dailySleepSummariesByDate&startDate=2026-11-27&endDate=2026-11-28
// The response is shown and also saved in the garmin_raw table.
export async function GET(request: Request) {
  if (!(await isOwnerSession())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const url = new URL(request.url)
  const path = url.searchParams.get('path')
  if (!path || !path.startsWith('/')) {
    return NextResponse.json({ error: 'Pass ?path=/... from the Swagger docs' }, { status: 400 })
  }
  const params: Record<string, string> = {}
  url.searchParams.forEach((v, k) => { if (k !== 'path' && k !== 'raw') params[k] = v })

  try {
    const res = await garminGet(createAdminClient(), 'probe', path, params)
    return NextResponse.json({ path, params, status: res.status, data: res.data })
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 })
  }
}
