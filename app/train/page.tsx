import { TabBar } from '@/components/TabBar'
import { createClient } from '@/lib/supabase/server'
import { formatPace, formatTime, getMuscleData, getRunData } from '@/lib/train'

export const dynamic = 'force-dynamic'

const STATUS_LABEL = { fresh: 'Fresh', recovering: 'Recovering', recent: 'Trained' } as const

function ago(hours: number | null): string {
  if (hours == null) return 'not in 3 wks'
  if (hours < 24) return 'today'
  const d = Math.floor(hours / 24)
  return d === 1 ? '1 day ago' : `${d} days ago`
}

function shortDate(date: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(date + 'T00:00:00Z'))
}

export default async function TrainPage() {
  const supabase = await createClient()
  const [muscles, runs] = await Promise.all([getMuscleData(supabase), getRunData(supabase)])
  const maxKm = Math.max(1, ...runs.weekly.map((w) => w.km))

  return (
    <>
      <main className="screen">
        <header className="header"><h1 className="display">Train</h1></header>

        {/* ---------- Strength ---------- */}
        <section className="hero" aria-label="Suggested session" style={{ alignItems: 'center' }}>
          <div>
            <div className="label">Suggested lift</div>
            <div className="hero-call" style={{ fontSize: 56 }}>{muscles.suggestion.name.toUpperCase()}</div>
          </div>
          <p className="hero-reason">{muscles.suggestion.groups.join(', ')}: rested {ago(muscles.suggestion.minRest === 999 ? null : muscles.suggestion.minRest).replace(' ago', '')}+</p>
        </section>

        <section className="card stack" aria-label="Muscle freshness">
          <div className="bar-head"><span className="label">Muscle freshness</span><span className="label">Sets · 7d</span></div>
          <div className="muscle-grid">
            {muscles.statuses.map((m) => (
              <div key={m.group} className={`muscle ${m.status}`}>
                <div className="muscle-name">{m.group}</div>
                <div className="muscle-meta">{STATUS_LABEL[m.status]} · {ago(m.hoursSince)}</div>
                <div className="muscle-sets mono">{m.sets7d}</div>
              </div>
            ))}
          </div>
          {muscles.unknownSets > 0 ? (
            <p className="muted" style={{ fontSize: 12 }}>
              {muscles.unknownSets} of {muscles.totalSets} sets this week had no exercise name on Garmin, so they aren&apos;t counted above.
              Picking the exercise on your watch (or editing it in Garmin Connect) fixes this.
            </p>
          ) : null}
        </section>

        {muscles.recentSessions.length ? (
          <section className="card stack" aria-label="Recent lifts">
            <div className="label">Recent lifts</div>
            {muscles.recentSessions.map((s) => (
              <div key={s.start} className="stack" style={{ gap: 4 }}>
                <div className="bar-head"><span style={{ fontWeight: 600, fontSize: 14 }}>{shortDate(s.start.slice(0, 10))}</span><span className="mono muted" style={{ fontSize: 12 }}>{s.totalSets} sets</span></div>
                {s.exercises.length ? s.exercises.map((e) => <div key={e} className="sub" style={{ marginTop: 0 }}>{e}</div>) : <div className="sub" style={{ marginTop: 0 }}>Exercises not named</div>}
              </div>
            ))}
          </section>
        ) : null}

        {/* ---------- Running ---------- */}
        <div className="grid-2">
          <section className="card">
            <div className="label" style={{ color: 'var(--alt)' }}>5K estimate</div>
            <div className="big">{runs.estimates ? formatTime(runs.estimates.fiveK) : '–'}</div>
            <div className="sub">{runs.estimates ? `${formatPace(runs.estimates.fiveK / 5)} /KM` : 'NEEDS A RUN'}</div>
          </section>
          <section className="card">
            <div className="label" style={{ color: 'var(--alt)' }}>10K estimate</div>
            <div className="big">{runs.estimates ? formatTime(runs.estimates.tenK) : '–'}</div>
            <div className="sub">{runs.vo2Latest ? `VO2 MAX ${runs.vo2Latest.value.toFixed(1)}${runs.vo2Change ? ` (${runs.vo2Change > 0 ? '+' : ''}${runs.vo2Change} /30D)` : ''}` : ''}</div>
          </section>
        </div>
        {runs.estimates ? (
          <p className="muted" style={{ fontSize: 12, padding: '0 4px' }}>
            Estimated from your fastest {runs.estimates.basisDistance === 5000 ? '5 km' : runs.estimates.basisDistance === 1609 ? 'mile' : '1 km'} split in the last 12 weeks ({shortDate(runs.estimates.basisDate)}).
            {runs.estimates.basisDistance !== 5000 ? ' A continuous 5 km effort will make this more accurate.' : ''}
          </p>
        ) : null}

        <section className="card stack" aria-label="Weekly running volume">
          <div className="bar-head">
            <span className="label">Weekly km</span>
            <span className="mono" style={{ fontSize: 12 }}>This week {runs.weekly.at(-1)!.km} km</span>
          </div>
          <div className="week-bars" role="img" aria-label={`Weekly km for the last 10 weeks: ${runs.weekly.map((w) => w.km).join(', ')}`}>
            {runs.weekly.map((w, i) => (
              <div key={w.weekStart} className="week-col">
                <span className="mono week-val">{w.km ? Math.round(w.km) : ''}</span>
                <div className={`week-bar${i === runs.weekly.length - 1 ? ' current' : ''}`} style={{ height: `${Math.max(2, (w.km / maxKm) * 100)}%` }} />
                <span className="mono week-label">{shortDate(w.weekStart).split(' ')[0]}</span>
              </div>
            ))}
          </div>
          {runs.volumeJump ? (
            <p className="muted" style={{ fontSize: 12 }}>Last week was {runs.volumeJump}% above your 3-week average. Keep this week similar before adding more.</p>
          ) : null}
        </section>

        <section className="card stack" aria-label="Easy running">
          <div className="bar-head">
            <span className="label">Easy runs · 4 weeks</span>
            <span className="mono" style={{ fontSize: 12 }}>{runs.easyRunCount4w} of {runs.runCount4w}</span>
          </div>
          {runs.runCount4w > 0 && runs.easyRunCount4w === 0 ? (
            <p className="muted" style={{ fontSize: 13 }}>
              None of your recent runs were mostly in heart-rate zones 1–2. Making one of your two weekly runs slow and conversational
              builds the aerobic base that brings 5K and 10K times down, and it recovers faster around lifting.
            </p>
          ) : null}
          {runs.easyPaceTrend.length >= 2 ? (
            <p className="muted" style={{ fontSize: 13 }}>
              Easy pace: {runs.easyPaceTrend.map((r) => `${formatPace(r.paceSPerKm)} @ ${r.avgHr} bpm`).join(' → ')}
            </p>
          ) : null}
          <div className="stack" style={{ gap: 6 }}>
            {runs.summaries.map((r) => (
              <div key={r.id} className="bar-head" style={{ fontSize: 12 }}>
                <span>{shortDate(r.date)} · {r.km} km{r.isEasy ? ' · easy' : ''}</span>
                <span className="mono">{formatPace(r.paceSPerKm)} /km · {r.avgHr ?? '–'} bpm</span>
              </div>
            ))}
          </div>
        </section>
      </main>
      <TabBar current="train" />
    </>
  )
}
