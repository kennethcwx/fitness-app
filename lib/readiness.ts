export type ReadinessCall = 'push' | 'maintain' | 'recover'

export type DailyHealthRow = {
  date: string
  sleep_seconds: number | null
  hrv_overnight_ms: number | null
  resting_hr: number | null
  training_readiness: number | null
}

export type Readiness = { call: ReadinessCall; score: number | null; reason: string } | null

function avg(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
}

function hours(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.round((seconds % 3600) / 60)
  return `${h}h ${m}m`
}

// v0 readiness. Uses Garmin Training Readiness when present; otherwise
// compares last night with the previous 7 days. `history` is newest first,
// with history[0] being last night.
export function computeReadiness(history: DailyHealthRow[]): Readiness {
  const today = history[0]
  if (!today) return null

  if (today.training_readiness != null) {
    const s = today.training_readiness
    const call: ReadinessCall = s >= 70 ? 'push' : s >= 40 ? 'maintain' : 'recover'
    const sleep = today.sleep_seconds ? `${hours(today.sleep_seconds)} sleep. ` : ''
    const reason =
      call === 'push' ? `${sleep}Good day for a hard session.` :
      call === 'maintain' ? `${sleep}Train, but keep it moderate.` :
      `${sleep}Easy movement or rest today.`
    return { call, score: s, reason }
  }

  const prev = history.slice(1, 8)
  const hrvBase = avg(prev.map((r) => r.hrv_overnight_ms).filter((v): v is number => v != null))
  const rhrBase = avg(prev.map((r) => r.resting_hr).filter((v): v is number => v != null))
  if (today.hrv_overnight_ms == null || hrvBase == null || prev.length < 3) return null

  let points = 0
  const notes: string[] = []
  const hrvDelta = (today.hrv_overnight_ms - hrvBase) / hrvBase
  if (hrvDelta >= -0.05) { points += 1; notes.push('HRV at or above your 7-day average') }
  else if (hrvDelta < -0.15) { points -= 1; notes.push('HRV well below your 7-day average') }
  else notes.push('HRV a little below average')

  if (today.resting_hr != null && rhrBase != null && today.resting_hr - rhrBase >= 5) {
    points -= 1; notes.push('resting HR up')
  }
  if (today.sleep_seconds != null) {
    if (today.sleep_seconds >= 7 * 3600) points += 1
    else if (today.sleep_seconds < 6 * 3600) { points -= 1; notes.push('short sleep') }
  }

  const call: ReadinessCall = points >= 2 ? 'push' : points >= 0 ? 'maintain' : 'recover'
  const sleep = today.sleep_seconds ? `${hours(today.sleep_seconds)} sleep. ` : ''
  const text = notes.slice(0, 2).join(', ')
  const reason = sleep + text.charAt(0).toUpperCase() + text.slice(1) + '.'
  return { call, score: null, reason }
}
