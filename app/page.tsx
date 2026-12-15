import Link from 'next/link'
import { localDate } from '@/lib/dates'
import { getToday, isLift, isRun } from '@/lib/today'
import { SyncButton } from '@/components/SyncButton'
import { hours } from '@/lib/readiness'
import { PageHeader } from '@/components/PageHeader'
import { Reveal } from '@/components/Reveal'
import { Sparkline } from '@/components/Sparkline'
import { CountUpNumber } from '@/components/CountUp'
import { ProgressBar, ProgressRing, GoalCheck, NewTag } from '@/components/Progress'
import { CardHead } from '@/components/CardHead'
import { EmptyState } from '@/components/EmptyState'
import { CalendarCheck, Dumbbell, Flame, Footprints, Gauge, HeartPulse, Moon, UtensilsCrossed, Weight } from 'lucide-react'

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
function dayWord(n: number, iso?: string | null): string {
  if (n > 7 && iso) return `on ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' }).format(new Date(iso))}`
  return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : `${n} days ago`
}

function Bar({ label, value, target, unit, tone }: { label: string; value: number; target: number | null; unit: string; tone: 'p' | 'c' | 'f' }) {
  // Compact: name and grams on one line above a thin bar.
  const ratio = target ? value / target : 0
  const over = ratio > 1.05
  return (
    <div className="bar-row">
      <div className="bar-head">
        <span><i className={`dot ${tone}`} /> {label}</span>
        <span className={over ? 'over' : undefined}>
          {tone === 'p' ? <GoalCheck storageKey="today-p" value={value} target={target} /> : null}
          {Math.round(value)}{target ? ` / ${Math.round(target)}` : ''} {unit}
        </span>
      </div>
      <ProgressBar storageKey={`today-${tone}`} label={label} value={value} target={target} tone={tone} over={over} />
    </div>
  )
}

// Last 7 nights of HRV: bar height is the reading, colour says where it sat
// against your normal range. Day letters underneath; tonight's bar is brightest.
function HrvWeek({ nights }: { nights: { date: string; hrv: number | null; low: number | null; high: number | null }[] }) {
  const vals = nights.map((n) => n.hrv).filter((v): v is number => v != null)
  if (vals.length < 2) return null
  const max = Math.max(...vals), min = Math.min(...vals) * 0.8
  const letter = (d: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'narrow' }).format(new Date(d + 'T00:00:00Z'))
  return (
    <div className="hrv-week" aria-label={`HRV last 7 nights: ${nights.map((n) => n.hrv ?? 'no reading').join(', ')}`}>
      <span className="hrv-week-label">HRV, last 7 nights</span>
      <div className="hrv-cols">
        {nights.map((n, i) => {
          const tone = n.hrv == null ? 'none' : n.low != null && n.hrv < n.low ? 'below' : n.high != null && n.hrv > n.high ? 'above' : 'in'
          const h = n.hrv == null ? 6 : 24 + ((n.hrv - min) / (max - min || 1)) * 76
          return (
            <div key={n.date} className={`hrv-col${i === nights.length - 1 ? ' last' : ''}`}>
              <span className="hrv-track"><span className={`hrv-bar ${tone}`} style={{ height: `${h}%` }} /></span>
              <span className="hrv-day">{letter(n.date)}</span>
            </div>
          )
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

  // Once you've trained today, "go hard" no longer applies: switch to recovery.
  const trained = !!(lift || run)
  const proteinLeft = t.targets.protein_g != null ? Math.round(t.targets.protein_g - t.eaten.protein_g) : null
  const doneAdvice = `${lift && run ? 'Lift and run' : lift ? 'Lift' : 'Run'} done. Recover now: ${
    proteinLeft != null && proteinLeft > 0 ? `${proteinLeft} g protein still to eat, and ` : ''}aim for 7–8 hours of sleep tonight.`

  const kcalLeft = t.targets.kcal != null ? Math.round(t.targets.kcal - t.eaten.kcal) : null
  const today = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(t.date + 'T00:00:00Z'))

  return (
    <main className="screen">
      <PageHeader title="Today" meta={today} />
      <SyncButton lastSyncAt={t.lastSyncAt} />

      <section className={`hero readiness call-${trained ? 'done' : t.readiness?.call ?? 'none'}`} aria-label="Readiness">
        <div className="label">{trained ? 'Today' : 'Readiness'}</div>
        {t.readiness ? (
          <>
            {trained ? (
              <>
                <div className="hero-call done">
                  <svg className="done-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5 9.5 18 20 6.5" pathLength={1} /></svg>
                  DONE TODAY
                </div>
                <p className="hero-advice">{doneAdvice}</p>
              </>
            ) : (
              <>
                <div className={`hero-call ${t.readiness.call}`}>{CALL_LABEL[t.readiness.call]}</div>
                <p className="hero-advice">{advice(t.readiness.call, t.readiness.reason, t.nextLift?.name ?? null)}</p>
              </>
            )}
            <dl className="stat-row">
              <div>
                <dt><Moon size={13} aria-hidden="true" /> Sleep</dt>
                <dd>{t.readiness.sleepSeconds ? hours(t.readiness.sleepSeconds) : '–'}</dd>
              </div>
              <div>
                <dt><Gauge size={13} aria-hidden="true" /> Sleep score</dt>
                <dd>{t.readiness.score != null ? <CountUpNumber value={t.readiness.score} storageKey="sleep-score" /> : '–'}</dd>
              </div>
              <div>
                <dt><HeartPulse size={13} aria-hidden="true" /> HRV</dt>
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
          <p className="hero-advice">No HRV reading for last night yet. Wear your watch to bed, and it syncs when you open the app.</p>
        )}
      </section>

      <h2 className="section-label">Training</h2>
      <div className="grid-2">
        <Link href="/train" className="card card-link">
          <CardHead icon={Footprints} title="Runs" tone="alt" meta="this week" />
          <div className="big">{t.runsThisWeek}<span className="big-of"> / {t.runsTarget}</span></div>
          <div className="sub">
            {run ? `Today ${((run.distance_m ?? 0) / 1000).toFixed(1)} km ${pace(run.avg_pace_s_per_km) ?? ''}`
              : t.runsThisWeek >= t.runsTarget ? 'Weekly target done' : 'No run today'}
          </div>
        </Link>
        <Link href="/train" className="card card-link">
          <CardHead icon={Dumbbell} title="Lifting" tone="accent" />
          <div className="big">{liftDays == null ? 'None yet' : dayWord(liftDays)}</div>
          <div className="sub">{lift ? 'Done today' : t.nextLift ? `Next up: ${t.nextLift.name.toLowerCase()}` : 'See suggested session'}</div>
        </Link>
      </div>

      <h2 className="section-label">Fuel</h2>
      <Reveal className="card fuel-today" aria-label="Food today">
        <Link href="/diet" className="card-title-link">
          <CardHead icon={Flame} title={DAY_LABEL[t.dayType]} meta={<>Diet <span aria-hidden="true">›</span></>} />
        </Link>
        {t.eaten.kcal === 0 ? (
          <EmptyState icon={UtensilsCrossed} title="Nothing logged yet today"
            body={t.targets.protein_g ? `Aim for ${fmt(t.targets.protein_g)} g protein across your meals.` : undefined}
            action={{ label: 'Log first meal', href: '/log' }} />
        ) : (
          <>
            <div className="fuel-row">
              <div className="fuel-ring sm">
                <ProgressRing storageKey="today-kcal" value={t.eaten.kcal} target={t.targets.kcal} size={96} stroke={9} />
                <div className="fuel-ring-text">
                  <span className="fuel-ring-num"><CountUpNumber value={Math.abs(kcalLeft ?? Math.round(t.eaten.kcal))} storageKey="kcal-left" /></span>
                  <span className="fuel-ring-label">{kcalLeft == null ? 'kcal' : kcalLeft >= 0 ? 'kcal left' : 'kcal over'}</span>
                </div>
              </div>
              <div className="fuel-bars">
                <Bar label="Protein" value={t.eaten.protein_g} target={t.targets.protein_g} unit="g" tone="p" />
                <Bar label="Carbs" value={t.eaten.carbs_g} target={t.targets.carbs_g} unit="g" tone="c" />
                <Bar label="Fat" value={t.eaten.fat_g} target={t.targets.fat_g} unit="g" tone="f" />
              </div>
            </div>
            <p className="fuel-sentence">{fuelSentence(t.eaten, t.targets)}</p>
            <div className="card-actions">
              <Link href="/log" className="chip">Log a meal</Link>
              <Link href="/diet" className="text-link">Change day type</Link>
            </div>
          </>
        )}
      </Reveal>

      <h2 className="section-label">Body &amp; habits</h2>
      <Link href="/body" className="card card-link weight-card">
        <CardHead icon={Weight} title="Weight" meta={<><NewTag id={t.lastWeighInAt} />7-day average</>} />
        <div className="weight-row">
          <div className="big">
            {t.weight7d != null ? <>{t.weight7d.toFixed(1)}<span className="unit-lc"> kg</span></> : '–'}
            {weightDelta != null && Math.abs(weightDelta) >= 0.05 ? (
              <span className="weight-delta">{weightDelta < 0 ? '↓' : '↑'}{Math.abs(weightDelta).toFixed(1)}</span>
            ) : null}
          </div>
          <div className="weight-spark" aria-hidden="true"><Sparkline values={t.weightTrend} label="Weight, 7-day average, last 3 weeks" width={110} height={32} /></div>
        </div>
        <div className="sub">
          {weighDays == null ? 'No weigh-ins yet'
            : `${t.lastWeight != null ? `${t.lastWeight.toFixed(1)} kg ` : 'Weighed in '}${dayWord(weighDays, t.lastWeighInAt).toLowerCase()}${t.weight7d != null ? (inBand ? ` · in your ${t.weightBand[0]}–${t.weightBand[1]} kg range` : ` · outside your ${t.weightBand[0]}–${t.weightBand[1]} kg range`) : ''}`}
        </div>
      </Link>

      <section className="card habits-card" aria-label="Habits">
        <CardHead icon={CalendarCheck} title="This week" />
        <div className="habits">
          <div><span className={`habit-num${t.habits.logStreak >= 3 ? ' hot' : ''}`}><CountUpNumber value={t.habits.logStreak} storageKey="streak" /></span><span className="habit-label">day{t.habits.logStreak === 1 ? '' : 's'} logging in a row</span></div>
          <div><span className="habit-num">{t.habits.proteinDays}<span className="habit-of">/7</span></span><span className="habit-label">days protein hit</span></div>
          <div><span className="habit-num">{t.habits.weighDays}<span className="habit-of">/7</span></span><span className="habit-label">days weighed in</span></div>
        </div>
      </section>
    </main>
  )
}
