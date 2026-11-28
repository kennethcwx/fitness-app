import { createClient } from '@supabase/supabase-js'
import { env } from '@/lib/env'

// Service-role client for server-only jobs (Garmin sync, weigh-in ingest).
// Bypasses row level security. Never import this from client code.
export function createAdminClient() {
  return createClient(env.supabaseUrl(), env.supabaseServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
