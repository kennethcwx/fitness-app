import { env } from '@/lib/env'

// All "day" logic uses the app timezone (Singapore by default), not UTC.

export function localDate(d: Date = new Date(), tz = env.timezone()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

export function addDays(date: string, days: number): string {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

// Start of the local day as an ISO timestamp, for timestamptz queries.
export function dayStartIso(date: string, tz = env.timezone()): string {
  // Find the UTC offset for that date in the timezone.
  const probe = new Date(date + 'T12:00:00Z')
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(probe)
  const offset = parts.find((p) => p.type === 'timeZoneName')?.value.replace('GMT', '') || '+00:00'
  return new Date(`${date}T00:00:00${offset === '' ? '+00:00' : offset}`).toISOString()
}

// Monday of the week containing `date`.
export function weekStart(date: string): string {
  const d = new Date(date + 'T00:00:00Z')
  const dow = (d.getUTCDay() + 6) % 7 // Monday = 0
  return addDays(date, -dow)
}

export function formatHeaderDate(date: string): string {
  const d = new Date(date + 'T00:00:00Z')
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
    .format(d)
    .toUpperCase()
    .replace(',', '')
}
