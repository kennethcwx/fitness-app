import { TabBar } from '@/components/TabBar'
import { formatHeaderDate, localDate } from '@/lib/dates'
import { getToday, isLift, isRun } from '@/lib/today'

export const dynamic = 'force-dynamic'

const DAY_LABEL = { run: 'RUN DAY', lift: 'LIFT DAY', both: 'RUN + LIFT', rest: 'REST DAY' } as const

function pace(sPerKm: number | null): string | null {
  if (!sPerKm) return null
  const m = Math.floor(sPerKm / 60)
  const s = Math.round(sPerKm % 60).toString().padStart(2, '0')
  return `${m}:${s} /km`
}

function daysAgo(iso: string, today: string): string {
  // Compare calendar days in the app timezone, not 24-hour periods.
  const days = Math.round(
    (new Date(today + 'T00:00:00Z').getTime() - new Date(localDate(new Date(iso)) + 'T00:00:00Z').getTime()) / 86_400_000,
  )
  return days <= 0 ? 'TODAY' : days === 1 ? 'YESTERDAY' : `${days} DAYS AGO`
}

function Bar({ label, value, target, unit, tone }: { label: string; value: number; target: number | null; unit: string; tone?: 'alt' | 'neutral' }) {
  const pct = target ? Math.min(100, Math.round((value / target) * 100)) : 0
  return (
    <div className="bar-row">
      <div className="bar-head">
        <span>{label}</span>
        <span>{Math.round(value)}{target ? ` / ${Math.round(target)}` : ''} {unit}</span>
      </div>
      <div className={`bar ${tone ?? ''}`}><span style={{ width: `${pct}%` }} /></div>
    </div>
  )
}

export default async function TodayPage() {
  const t = await getToday()
  const run = t.todayActivities.find((a) => isRun(a.activity_type))
  const lift = t.todayActivities.find((a) => isLift(a.activity_type))
  const weightDelta = t.weight7d != null && t.weightPrev7d != null ? t.weight7d - t.weightPrev7d : null
  const inBand = t.weight7d != null && t.weight7d >= t.weightBand[0] && t.weight7d <= t.weightBand[1]

  return (
    <>
      <main className="screen">
        <header className="header">
          <h1 className="display">Today</h1>
          <span className="mono muted" style={{ fontSize: 12 }}>{formatHeaderDate(t.date)}</span>
        </header>

        <section className="hero" aria-label="Readiness">
          {t.readiness ? (
            <>
              <div>
                <div className="label">Readiness{t.readiness.score != null ? ` · Sleep ${t.readiness.score}` : ''}</div>
                <div className={`hero-call ${t.readiness.call}`}>{t.readiness.call.toUpperCase()}</div>
              </div>
              <p className="hero-reason">{t.readiness.reason}</p>
            </>
          ) : (
            <div>
              <div className="label">Readiness</div>
              <p className="hero-reason" style={{ textAlign: 'left', maxWidth: 'none', marginTop: 8 }}>
                No HRV reading for last night yet.
              </p>
            </div>
          )}
        </section>

        <div className="grid-2">
          <section className="card">
            <div className="label" style={{ color: 'var(--alt)' }}>Runs this week</div>
            <div className="big">{t.runsThisWeek} OF {t.runsTarget}</div>
            <div className="sub">
              {run ? `TODAY ${((run.distance_m ?? 0) / 1000).toFixed(1)} KM ${pace(run.avg_pace_s_per_km) ?? ''}` : 'NO RUN TODAY'}
            </div>
          </section>
          <section className="card">
            <div className="label" style={{ color: 'var(--accent-text)' }}>Last lift</div>
            <div className="big">{lift ? 'TODAY' : t.lastLift ? daysAgo(t.lastLift.start_time, t.date) : 'NONE YET'}</div>
            <div className="sub">{(lift ?? t.lastLift)?.name ?? '—'}</div>
          </section>
        </div>

        <section className="card stack" aria-label="Food today">
          <div className="bar-head" style={{ alignItems: 'baseline' }}>
            <span className="display" style={{ fontSize: 20 }}>
              FUEL · {DAY_LABEL[t.dayType]}{t.dayTypeSource === 'guess' ? '?' : ''}
            </span>
            <span className="mono" style={{ fontSize: 12 }}>
              {Math.round(t.eaten.kcal)}{t.targets.kcal ? ` / ${Math.round(t.targets.kcal)}` : ''} kcal
            </span>
          </div>
          <Bar label="PROTEIN" value={t.eaten.protein_g} target={t.targets.protein_g} unit="g" />
          <Bar label="CARBS" value={t.eaten.carbs_g} target={t.targets.carbs_g} unit="g" tone="alt" />
          <Bar label="FAT" value={t.eaten.fat_g} target={t.targets.fat_g} unit="g" tone="neutral" />
          <a href="/targets" className="muted" style={{ fontSize: 12 }}>
            {t.dayTypeSource === 'guess' ? 'No training logged yet today. Change day type or targets ›' : 'Change day type or targets ›'}
          </a>
        </section>

        <a href="/body" className="card card-link" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="label">Weight · 7d avg</div>
            <div className="sub">BAND {t.weightBand[0]}–{t.weightBand[1]} KG{t.weight7d != null ? (inBand ? ' · IN' : ' · OUT') : ''}</div>
          </div>
          <div className="display" style={{ fontSize: 26 }}>
            {t.weight7d != null ? `${t.weight7d.toFixed(1)} KG` : '—'}
            {weightDelta != null ? (
              <span style={{ fontSize: 16, color: 'var(--accent-text)', marginLeft: 6 }}>
                {weightDelta <= 0 ? '↓' : '↑'}{Math.abs(weightDelta).toFixed(1)}
              </span>
            ) : null}
          </div>
        </a>
      </main>
      <TabBar current="today" />
    </>
  )
}
