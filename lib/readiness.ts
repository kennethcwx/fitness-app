export type ReadinessCall = 'push' | 'maintain' | 'recover'

export type DailyHealthRow = {
  date: string
  sleep_seconds: number | null
  sleep_score: number | null
  hrv_overnight_ms: number | null
  hrv_baseline_low: number | null
  hrv_baseline_high: number | null
  resting_hr: number | null
}

export type Readiness = {
  call: ReadinessCall
  score: number | null      // Garmin sleep score
  reason: string            // what to do today
  why: string               // the main signals behind the call
  sleepSeconds: number | null
  hrv: number | null
  hrvStatus: 'below' | 'in' | 'above' | null
} | null

const ADVICE: Record<ReadinessCall, string> = {
  push: 'Good day for intervals or a heavy lift.',
  maintain: 'Train, but keep the intensity moderate.',
  recover: 'Keep it easy today: a walk, mobility or rest.',
}

function avg(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
}

export function hours(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.round((seconds % 3600) / 60)
  return `${h}h ${m}m`
}

// v1 readiness from last night's data. history is newest first; history[0]
// is today's row (Garmin dates sleep and HRV by the morning they end).
//
// HRV: compared with Garmin's own balanced range for you when available,
// otherwise with the previous 7 nights. Sleep score and resting HR adjust it.
// Points: >= 2 push, 0..1 maintain, < 0 recover.
export function computeReadiness(history: DailyHealthRow[]): Readiness {
  const today = history[0]
  if (!today || today.hrv_overnight_ms == null) return null

  let points = 0
  const notes: string[] = []
  const hrv = today.hrv_overnight_ms

  if (today.hrv_baseline_low != null && today.hrv_baseline_high != null) {
    if (hrv < today.hrv_baseline_low) { points -= 1; notes.push(`HRV ${hrv} ms, below your normal range`) }
    else { points += 1; notes.push(`HRV ${hrv} ms, in your normal range`) }
  } else {
    const base = avg(history.slice(1, 8).map((r) => r.hrv_overnight_ms).filter((v): v is number => v != null))
    if (base == null) return null
    const delta = (hrv - base) / base
    if (delta >= -0.05) { points += 1; notes.push(`HRV ${hrv} ms, at or above average`) }
    else if (delta < -0.15) { points -= 1; notes.push(`HRV ${hrv} ms, well below average`) }
    else notes.push(`HRV ${hrv} ms, a little below average`)
  }

  const rhrBase = avg(history.slice(1, 8).map((r) => r.resting_hr).filter((v): v is number => v != null))
  if (today.resting_hr != null && rhrBase != null && today.resting_hr - rhrBase >= 5) {
    points -= 1; notes.push('resting HR up')
  }

  if (today.sleep_score != null) {
    if (today.sleep_score >= 80) points += 1
    else if (today.sleep_score < 60) { points -= 1; notes.push(`sleep score ${today.sleep_score}`) }
  } else if (today.sleep_seconds != null) {
    if (today.sleep_seconds >= 7 * 3600) points += 1
    else if (today.sleep_seconds < 6 * 3600) { points -= 1; notes.push('short sleep') }
  }

  const call: ReadinessCall = points >= 2 ? 'push' : points >= 0 ? 'maintain' : 'recover'
  const text = notes.slice(0, 2).join(', ').replace(/^HRV \d+ ms, /, 'HRV ')
  const hrvStatus = today.hrv_baseline_low != null && today.hrv_baseline_high != null
    ? hrv < today.hrv_baseline_low ? 'below' : hrv > today.hrv_baseline_high ? 'above' : 'in'
    : null
  return {
    call, score: today.sleep_score, reason: ADVICE[call],
    why: text.charAt(0).toUpperCase() + text.slice(1) + '.',
    sleepSeconds: today.sleep_seconds, hrv, hrvStatus,
  }
}
