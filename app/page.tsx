import Link from 'next/link'
import { formatHeaderDate, localDate } from '@/lib/dates'
import { getToday, isLift, isRun } from '@/lib/today'
import { SyncButton } from '@/components/SyncButton'
import { hours } from '@/lib/readiness'

const fmt = (n: number) => Math.round(n).toLocaleString('en-US')

export const dynamic = 'force-dynamic'

const DAY_LABEL = { run: 'Run day', lift: 'Lift day', both: 'Run + lift day', rest: 'Rest day' } as const

function pace(sPerKm: number | null): string | null {
  if (!sPerKm) return null
  const m = Math.floor(sPerKm / 60)
  const s = Math.round(sPerKm % 60).toString().padStart(2, '0')
  return `${m}:${s} /km`
}

// Calendar days in the app timezone, not 24-hour periods.
function daysBetween(iso: string, today: string): number {
  return Math.round(
    (new Date(today + 'T00:00:00Z').getTime() - new Date(localDate(new Date(iso)) + 'T00:00:00Z').getTime()) / 86_400_000,
  )
}
function dayWord(n: number): string {
  return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : `${n} days ago`
}

function Bar({ label, value, target, unit, tone }: { label: string; value: number; target: number | null; unit: string; tone?: 'alt' | 'neutral' }) {
  const ratio = target ? value / target : 0
  const over = ratio > 1.05
  return (
    <div className="bar-row">
      <div className="bar-head">
        <span>{label}</span>
        <span className={over ? 'over' : undefined}>{Math.round(value)}{target ? ` / ${Math.round(target)}` : ''} {unit}</span>
      </div>
      <div className={`bar ${tone ?? ''}${over ? ' over' : ''}`} role="progressbar" aria-label={label}
        aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={target ? Math.round(target) : undefined}>
        <span style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }} />
      </div>
    </div>
  )
}

// One plain sentence that says what to do next with food today.
function fuelSentence(eaten: { kcal: number; protein_g: number }, targets: { kcal: number | null; protein_g: number | null }): string {
  if (!targets.kcal || !targets.protein_g) return 'Targets are being worked out from your Garmin data.'
  const proteinLeft = Math.round(targets.protein_g - eaten.protein_g)
  const kcalLeft = Math.round(targets.kcal - eaten.kcal)
  if (eaten.kcal === 0) return `Nothing logged yet. Aim for ${fmt(targets.protein_g)} g protein across your meals.`
  if (proteinLeft <= 0 && kcalLeft >= 0) return `Protein target reached, with ${fmt(kcalLeft)} kcal still to go.`
  if (proteinLeft <= 0) return `Protein target reached. You’re ${fmt(-kcalLeft)} kcal over for today.`
  if (kcalLeft < 0) return `${proteinLeft} g protein still to go, but you’re ${fmt(-kcalLeft)} kcal over. Pick lean protein.`
  return `${proteinLeft} g protein and ${fmt(kcalLeft)} kcal left today.`
}

export default async function TodayPage() {
  const t = await getToday()
  const run = t.todayActivities.find((a) => isRun(a.activity_type))
  const lift = t.todayActivities.find((a) => isLift(a.activity_type))
  const weightDelta = t.weight7d != null && t.weightPrev7d != null ? t.weight7d - t.weightPrev7d : null
  const inBand = t.weight7d != null && t.weight7d >= t.weightBand[0] && t.weight7d <= t.weightBand[1]
  const weighDays = t.lastWeighInAt ? daysBetween(t.lastWeighInAt, t.date) : null
  const liftDays = lift ? 0 : t.lastLift ? daysBetween(t.lastLift.start_time, t.date) : null

  return (
    <main className="screen">
      <header className="header">
        <h1 className="display">Today</h1>
        <span className="mono muted" style={{ fontSize: 12 }}>{formatHeaderDate(t.date)}</span>
      </header>
      <SyncButton lastSyncAt={t.lastSyncAt} />

      <section className="hero readiness" aria-label="Readiness">
        <div className="label">Readiness</div>
        {t.readiness ? (
          <>
            <div className={`hero-call ${t.readiness.call}`}>{t.readiness.call.toUpperCase()}</div>
            <p className="hero-advice">{t.readiness.reason}</p>
            <dl className="stat-row">
              <div>
                <dt>Sleep</dt>
                <dd>{t.readiness.sleepSeconds ? hours(t.readiness.sleepSeconds) : '–'}</dd>
              </div>
              <div>
                <dt>Sleep score</dt>
                <dd>{t.readiness.score ?? '–'}</dd>
              </div>
              <div>
                <dt>HRV</dt>
                <dd>
                  {t.readiness.hrv != null ? <>{t.readiness.hrv}<span className="dd-unit"> ms</span></> : '–'}
                  {t.readiness.hrvStatus ? (
                    <span className={`dd-note ${t.readiness.hrvStatus}`}>
                      {t.readiness.hrvStatus === 'in' ? 'normal' : t.readiness.hrvStatus === 'below' ? 'low' : 'high'}
                    </span>
                  ) : null}
                </dd>
              </div>
            </dl>
          </>
        ) : (
          <p className="hero-advice">No HRV reading for last night yet. Wear your watch to bed, then tap Sync now in the morning.</p>
        )}
      </section>

      <div className="grid-2">
        <Link href="/train" className="card card-link">
          <div className="label" style={{ color: 'var(--alt)' }}>Runs this week</div>
          <div className="big">{t.runsThisWeek} of {t.runsTarget}</div>
          <div className="sub">
            {run ? `Today ${((run.distance_m ?? 0) / 1000).toFixed(1)} km ${pace(run.avg_pace_s_per_km) ?? ''}`
              : t.runsThisWeek >= t.runsTarget ? 'Weekly target done' : 'No run today'}
          </div>
        </Link>
        <Link href="/train" className="card card-link">
          <div className="label" style={{ color: 'var(--accent-text)' }}>Last lift</div>
          <div className="big">{liftDays == null ? 'None yet' : dayWord(liftDays)}</div>
          <div className="sub">{lift ? 'Done today' : t.nextLift ? `Next up: ${t.nextLift.name.toLowerCase()} day` : 'See suggested session'}</div>
        </Link>
      </div>

      <section className="card stack" aria-label="Food today">
        <div className="bar-head" style={{ alignItems: 'baseline' }}>
          <span className="display" style={{ fontSize: 20 }}>Fuel · {DAY_LABEL[t.dayType]}</span>
          <span className="mono" style={{ fontSize: 12 }}>
            {fmt(t.eaten.kcal)}{t.targets.kcal ? ` / ${fmt(t.targets.kcal)}` : ''} kcal
          </span>
        </div>
        <p className="fuel-sentence">{fuelSentence(t.eaten, t.targets)}</p>
        <Bar label="Protein" value={t.eaten.protein_g} target={t.targets.protein_g} unit="g" />
        <Bar label="Carbs" value={t.eaten.carbs_g} target={t.targets.carbs_g} unit="g" tone="alt" />
        <Bar label="Fat" value={t.eaten.fat_g} target={t.targets.fat_g} unit="g" tone="neutral" />
        <div className="card-actions">
          <Link href="/log" className="chip">Log a meal</Link>
          <Link href="/targets" className="text-link">
            {t.dayTypeSource === 'guess' ? 'Training later? Change day type' : 'Change day type or targets'}
          </Link>
        </div>
      </section>

      <Link href="/body" className="card card-link" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <div className="label">Weight, 7-day average</div>
          <div className="sub">
            {weighDays == null ? 'No weigh-ins yet'
              : `Weighed in ${dayWord(weighDays).toLowerCase()}${t.weight7d != null ? (inBand ? `. In your ${t.weightBand[0]}–${t.weightBand[1]} kg range` : `. Outside your ${t.weightBand[0]}–${t.weightBand[1]} kg range`) : ''}`}
          </div>
        </div>
        <div className="display" style={{ fontSize: 26, whiteSpace: 'nowrap' }}>
          {t.weight7d != null ? <>{t.weight7d.toFixed(1)}<span className="unit-lc"> kg</span></> : '–'}
          {weightDelta != null && Math.abs(weightDelta) >= 0.05 ? (
            <span style={{ fontSize: 16, color: 'var(--muted)', marginLeft: 6 }}>
              {weightDelta < 0 ? '↓' : '↑'}{Math.abs(weightDelta).toFixed(1)}
            </span>
          ) : null}
        </div>
      </Link>
    </main>
  )
}
