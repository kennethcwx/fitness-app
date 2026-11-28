import { timingSafeEqual } from 'node:crypto'
import { createClient } from '@/lib/supabase/server'
import { env } from '@/lib/env'

export function bearerMatches(request: Request, secret: string): boolean {
  const header = request.headers.get('authorization') ?? ''
  const given = Buffer.from(header.replace(/^Bearer\s+/i, ''))
  const expected = Buffer.from(secret)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

// True when the request comes from the signed-in owner.
export async function isOwnerSession(): Promise<boolean> {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  return (data.user?.email ?? '').toLowerCase() === env.allowedEmail()
}
