// Reads environment variables lazily so a missing one fails with a clear
// message at request time instead of breaking the build.
function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing environment variable: ${name}`)
  return value
}

export const env = {
  supabaseUrl: () => required('NEXT_PUBLIC_SUPABASE_URL'),
  supabaseAnonKey: () => required('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
  supabaseServiceRoleKey: () => required('SUPABASE_SERVICE_ROLE_KEY'),
  allowedEmail: () => required('ALLOWED_EMAIL').trim().toLowerCase(),
  cronSecret: () => required('CRON_SECRET'),
  ingestSecret: () => required('INGEST_SECRET'),
  garminApiKey: () => required('GARMIN_API_KEY'),
  // Confirm this against Garmin's Personal API Swagger docs.
  garminApiBase: () => process.env.GARMIN_API_BASE || 'https://personal.connectapi.garmin.com',
  timezone: () => process.env.APP_TIMEZONE || 'Asia/Singapore',
}
