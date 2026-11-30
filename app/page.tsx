import Link from 'next/link'
import { localDate } from '@/lib/dates'
import { getToday, isLift, isRun } from '@/lib/today'
import { SyncButton } from '@/components/SyncButton'
import { hours } from '@/lib/readiness'
import { PageHeader } from '@/components/PageHeader'
import { Reveal } from '@/components/Reveal'
import { Sparkline } from '@/components/Sparkline'
import { CountUpNumber } from '@/components/CountUp'

const fmt = (n: number) => Math.round(n).toLocaleString('en-US')

export const dynamic = 'force-dynamic'

// Readiness is about intensity, not which muscles to train, so the calls avoid
// split names like "push".
const CALL_LABEL = { push: 'GO HARD', maintain: 'STEADY', recover: 'RECOVER' } as const
function advice(call: keyof typeof CALL_LABEL, fallback: string, nextLift: string | null): string {
  if (!nextLift) return fallback
  const s = nextLift.toLowerCase()
  if (call === 'push') return `Good day for a heavy ${s} session or intervals.`
  if (call === 'maintain') return `Train at moderate effort: a ${s} session or an easy run.`
  return fallback
}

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

function Bar({ label, value, target, unit, tone }: { label: string; value: number; target: number | null; unit: string; tone: 'p' | 'c' | 'f' }) {
  const ratio = target ? value / target : 0
  const over = ratio > 1.05
  return (
    <div className="bar-row">
      <div className="bar-head">
        <span><i className={`dot ${tone}`} /> {label}</span>
        <span className={over ? 'over' : undefined}>{Math.round(value)}{target ? ` / ${Math.round(target)}` : ''} {unit}</span>
      </div>
      <div className={`bar grow ${tone}${over ? ' over' : ''}`} role="progressbar" aria-label={label}
        aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={target ? Math.round(target) : undefined}>
        <span style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }} />
      </div>
    </div>
  )
}

// Last 7 nights of HRV: bar height is the reading, colour says where it sat
// against your normal range.
function HrvWeek({ nights }: { nights: { date: string; hrv: number | null; low: number | null; high: number | null }[] }) {
  const vals = nights.map((n) => n.hrv).filter((v): v is number => v != null)
  if (vals.length < 2) return null
  const max = Math.max(...vals), min = Math.min(...vals) * 0.8
  return (
    <div className="hrv-week" aria-label={`HRV last 7 nights: ${nights.map((n) => n.hrv ?? 'no reading').join(', ')}`}>
      <span className="hrv-week-label">HRV, last 7 nights</span>
      <div className="hrv-bars">
        {nights.map((n, i) => {
          const tone = n.hrv == null ? 'none' : n.low != null && n.hrv < n.low ? 'below' : n.high != null && n.hrv > n.high ? 'above' : 'in'
          const h = n.hrv == null ? 8 : 20 + ((n.hrv - min) / (max - min || 1)) * 80
          return <span key={n.date} className={`hrv-bar ${tone}${i === nights.length - 1 ? ' last' : ''}`} style={{ height: `${h}%` }} />
        })}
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
      <PageHeader title="Today" meta={new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(t.date + 'T00:00:00Z'))} />
      <SyncButton lastSyncAt={t.lastSyncAt} />

      <section className="hero readiness" aria-label="Readiness">
        <div className="label">Readiness</div>
        {t.readiness ? (
          <>
            <div className={`hero-call ${t.readiness.call}`}>{CALL_LABEL[t.readiness.call]}</div>
            <p className="hero-advice">{advice(t.readiness.call, t.readiness.reason, lift ? null : t.nextLift?.name ?? null)}</p>
            <dl className="stat-row">
              <div>
                <dt>Sleep</dt>
                <dd>{t.readiness.sleepSeconds ? hours(t.readiness.sleepSeconds) : '–'}</dd>
              </div>
              <div>
                <dt>Sleep score</dt>
                <dd>{t.readiness.score != null ? <CountUpNumber value={t.readiness.score} storageKey="sleep-score" /> : '–'}</dd>
              </div>
              <div>
                <dt>HRV</dt>
                <dd>
                  {t.readiness.hrv != null ? <><CountUpNumber value={Number(t.readiness.hrv)} storageKey="hrv" /><span className="dd-unit"> ms</span></> : '–'}
                  {t.readiness.hrvStatus ? (
                    <span className={`dd-note ${t.readiness.hrvStatus}`}>
                      {t.readiness.hrvStatus === 'in' ? 'normal' : t.readiness.hrvStatus === 'below' ? 'low' : 'high'}
                    </span>
                  ) : null}
                </dd>
              </div>
            </dl>
            <HrvWeek nights={t.hrvWeek} />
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

      <Reveal className="card stack" aria-label="Food today">
        <Link href="/diet" className="card-head fuel-head">
          <span className="display" style={{ fontSize: 20 }}>Fuel · {DAY_LABEL[t.dayType]} <span className="chev" aria-hidden="true">›</span></span>
          <span className="mono" style={{ fontSize: 12 }}>
            <CountUpNumber value={Math.round(t.eaten.kcal)} storageKey="kcal-today" />{t.targets.kcal ? ` / ${fmt(t.targets.kcal)}` : ''} kcal
          </span>
        </Link>
        <p className="fuel-sentence">{fuelSentence(t.eaten, t.targets)}</p>
        <Bar label="Protein" value={t.eaten.protein_g} target={t.targets.protein_g} unit="g" tone="p" />
        <Bar label="Carbs" value={t.eaten.carbs_g} target={t.targets.carbs_g} unit="g" tone="c" />
        <Bar label="Fat" value={t.eaten.fat_g} target={t.targets.fat_g} unit="g" tone="f" />
        <div className="card-actions">
          <Link href="/log" className="chip">Log a meal</Link>
          <Link href="/diet" className="text-link">
            {t.dayTypeSource === 'guess' ? 'Training later? Change day type' : 'Change day type'}
          </Link>
        </div>
      </Reveal>

      <section className="card habits" aria-label="Habits">
        <div><span className="habit-num mono">{t.habits.logStreak}</span><span className="habit-label">day{t.habits.logStreak === 1 ? '' : 's'} logging in a row</span></div>
        <div><span className="habit-num mono">{t.habits.proteinDays}<span className="habit-of">/7</span></span><span className="habit-label">days protein hit</span></div>
        <div><span className="habit-num mono">{t.habits.weighDays}<span className="habit-of">/7</span></span><span className="habit-label">days weighed in</span></div>
      </section>

      <Link href="/trends" className="card card-link" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <div className="label">Weight, 7-day average</div>
          <div className="sub">
            {weighDays == null ? 'No weigh-ins yet'
              : `Weighed in ${dayWord(weighDays).toLowerCase()}${t.weight7d != null ? (inBand ? `. In your ${t.weightBand[0]}–${t.weightBand[1]} kg range` : `. Outside your ${t.weightBand[0]}–${t.weightBand[1]} kg range`) : ''}`}
          </div>
        </div>
        <div className="weight-spark" aria-hidden="true"><Sparkline values={t.weightTrend} label="Weight, 7-day average, last 3 weeks" width={90} height={28} /></div>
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
