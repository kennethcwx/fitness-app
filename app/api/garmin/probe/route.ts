import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isOwnerSession } from '@/lib/auth'
import { garminGet, windowFor } from '@/lib/garmin'
import { addDays, localDate } from '@/lib/dates'

export const dynamic = 'force-dynamic'

// For finding the right Garmin paths. Signed-in owner only.
//   /api/garmin/probe?path=/wellness-api/rest/sleeps
//   /api/garmin/probe?path=/some/path&date=2026-11-27     (adds the 24h window params)
//   /api/garmin/probe?path=/some/path&raw=1&foo=bar        (passes your own params only)
// The response is shown and also saved in the garmin_raw table.
export async function GET(request: Request) {
  if (!(await isOwnerSession())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const url = new URL(request.url)
  const path = url.searchParams.get('path')
  if (!path || !path.startsWith('/')) {
    return NextResponse.json({ error: 'Pass ?path=/... from the Swagger docs' }, { status: 400 })
  }

  const params: Record<string, string | number> = {}
  url.searchParams.forEach((v, k) => { if (!['path', 'date', 'raw'].includes(k)) params[k] = v })
  if (!url.searchParams.get('raw')) {
    Object.assign(params, windowFor(url.searchParams.get('date') ?? addDays(localDate(), -1)))
  }

  try {
    const res = await garminGet(createAdminClient(), 'probe', path, params)
    return NextResponse.json({ path, params, status: res.status, data: res.data })
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 })
  }
}
