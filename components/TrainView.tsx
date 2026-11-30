import { PageHeader } from '@/components/PageHeader'
import { formatPace, type getMuscleData, type getRunData } from '@/lib/train'
import { BodyFigure } from '@/components/BodyFigure'
import { BodyMap } from '@/components/BodyMap'
import { Reveal } from '@/components/Reveal'
import { Sparkline } from '@/components/Sparkline'
import { CountUpTime } from '@/components/CountUp'
import { NameSets } from '@/components/NameSets'
import { EXERCISE_OPTIONS } from '@/lib/muscles'

const ALL_EXERCISES = EXERCISE_OPTIONS.map(({ key, name }) => ({ key, name }))

function shortDate(date: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(date + 'T00:00:00Z'))
}

function restedFor(hours: number): string {
  if (hours >= 999) return 'not trained in 3 weeks'
  if (hours < 24) return 'trained today'
  const d = Math.floor(hours / 24)
  return `rested ${d} day${d === 1 ? '' : 's'}`
}

const ZONE_CLASS = ['z12', 'z12', 'z3', 'z45', 'z45']

export function TrainView({ muscles, runs }: { muscles: Awaited<ReturnType<typeof getMuscleData>>; runs: Awaited<ReturnType<typeof getRunData>> }) {
  const maxKm = Math.max(1, ...runs.weekly.map((w) => w.km), runs.volumeBand?.high ?? 0)
  const thisWeek = runs.weekly.at(-1)!
  const easyPct = runs.runCount4w ? runs.easyRunCount4w / runs.runCount4w : 0
  const target = new Set(muscles.suggestion.groups)

  return (
    <main className="screen">
      <PageHeader title="Train" meta={muscles.totalSets ? `${muscles.totalSets} sets this week` : undefined} />

      {/* ---------- Strength ---------- */}
      <section className="hero train-hero" aria-label="Suggested session">
        <div>
          <div className="label">Suggested lift</div>
          <div className="hero-call">{muscles.suggestion.name.toUpperCase()}</div>
          <p className="hero-advice">
            {muscles.suggestion.groups.map((g) => g[0].toUpperCase() + g.slice(1)).join(', ')}. {muscles.suggestion.minRest >= 48 ? `${restedFor(muscles.suggestion.minRest)[0].toUpperCase()}${restedFor(muscles.suggestion.minRest).slice(1)}.` : `Fewest sets this week (${muscles.suggestion.sets7d}).`}
          </p>
        </div>
        <BodyFigure
          height={104}
          label={`Suggested muscles: ${muscles.suggestion.groups.join(', ')}`}
          classFor={(g) => (target.has(g) ? 'm-target' : 'm-none')}
        />
      </section>

      <section className="card stack" aria-label="Muscle freshness">
        <div className="bar-head"><span className="label">Muscle freshness</span><span className="hint">Tap a muscle</span></div>
        <BodyMap statuses={muscles.statuses} />
        {muscles.unknownSets > 0 ? (
          <details className="notice warn unnamed">
            <summary>
              <span><strong className="mono">{muscles.unknownSets}</strong> of {muscles.totalSets} sets this week are unnamed</span>
              <span className="text-link" aria-hidden="true">How to fix</span>
            </summary>
            <p>Garmin logged them as &quot;Unknown&quot;, so they aren&apos;t counted on the map. Tap &quot;Name them&quot; on a workout below to fix it here. For the future, pick the exercise on your watch between sets, or start a saved Garmin workout so sets are named for you.</p>
          </details>
        ) : null}
      </section>

      {muscles.recentSessions.length ? (
        <section className="stack" aria-label="Recent lifts">
          <div className="label" style={{ padding: '0 2px' }}>Recent lifts</div>
          {muscles.recentSessions.map((s) => (
            <article key={s.id} className="card lift-card">
              <div className="lift-head">
                <BodyFigure height={64} label={`Worked: ${s.muscles.join(', ') || 'not named'}`} classFor={(g) => (s.muscles.includes(g) ? 'm-hit' : 'm-none')} />
                <div style={{ minWidth: 0 }}>
                  <div className="lift-date">{shortDate(s.start.slice(0, 10))}</div>
                  <div className="sub" style={{ marginTop: 2 }}>
                    <span className="mono">{s.totalSets}</span> sets{s.unnamedSets ? <> · <span className="mono">{s.unnamedSets}</span> unnamed</> : null}
                  </div>
                </div>
              </div>
              {s.exercises.length ? (
                <ul className="lift-list">
                  {s.exercises.map((e) => (
                    <li key={e.name}>
                      <span className="lift-name">{e.name}{e.labelled ? <span className="named-tag">named by you</span> : null}</span>
                      <span className="set-dots" aria-label={`${e.sets} sets`}>
                        {Array.from({ length: Math.min(e.sets, 8) }, (_, i) => <i key={i} />)}
                      </span>
                      <span className="lift-load mono">
                        {e.reps}{e.weight ? <> × {e.weight}<span className="unit"> kg</span></> : null}
                        {e.heavier ? <span className="up" title="Heavier than last time" aria-label="heavier than last time">↑</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {s.unnamed ? <NameSets activityId={s.id} unnamed={s.unnamed} yourExercises={muscles.yourExercises} allExercises={ALL_EXERCISES} /> : null}
            </article>
          ))}
        </section>
      ) : null}

      {/* ---------- Running ---------- */}
      <Reveal as="div" className="grid-2">
        <section className="card est-card">
          <div className="label" style={{ color: 'var(--alt)' }}>5K estimate</div>
          <div className="big">{runs.estimates ? <CountUpTime seconds={runs.estimates.fiveK} storageKey="est-5k" /> : '–'}</div>
          <div className="sub">{runs.estimates ? `${formatPace(runs.estimates.fiveK / 5)} /km` : 'Needs a run'}</div>
          <Sparkline values={runs.weekly.map((w) => w.best5k)} lowerIsBetter label="Best 5K effort per week, last 10 weeks" />
        </section>
        <section className="card est-card">
          <div className="label" style={{ color: 'var(--alt)' }}>10K estimate</div>
          <div className="big">{runs.estimates ? <CountUpTime seconds={runs.estimates.tenK} storageKey="est-10k" /> : '–'}</div>
          <div className="sub">
            {runs.vo2Latest ? <>VO₂ max <span className="mono">{runs.vo2Latest.value.toFixed(1)}</span>{runs.vo2Change ? <span className={runs.vo2Change > 0 ? 'trend-up' : 'trend-down'}> {runs.vo2Change > 0 ? '↑' : '↓'}{Math.abs(runs.vo2Change)}</span> : null}</> : ''}
          </div>
          <Sparkline values={runs.vo2Series} label="VO2 max, last 30 readings" />
        </section>
      </Reveal>
      {runs.estimates ? (
        <p className="muted" style={{ fontSize: 12, padding: '0 4px' }}>
          From your fastest {runs.estimates.basisDistance === 5000 ? '5 km' : runs.estimates.basisDistance === 1609 ? 'mile' : '1 km'} split in 12 weeks ({shortDate(runs.estimates.basisDate)}). Lines show best 5K effort per week and VO₂ max.
        </p>
      ) : null}

      <Reveal className="card stack" aria-label="Weekly running volume">
        <div className="bar-head">
          <span className="label">Weekly km</span>
          <span className="mono" style={{ fontSize: 12 }}>
            This week {thisWeek.km} km{runs.volumeBand ? <span className="muted" style={{ fontSize: 12 }}> / {runs.volumeBand.low}–{runs.volumeBand.high}</span> : null}
          </span>
        </div>
        <div className="week-chart" role="img" aria-label={`Weekly km for the last 10 weeks: ${runs.weekly.map((w) => `${w.km} (${w.easyKm} easy)`).join(', ')}`}>
          {runs.volumeBand ? (
            <div className="vol-band" style={{ bottom: `${(runs.volumeBand.low / maxKm) * 100}%`, height: `${((runs.volumeBand.high - runs.volumeBand.low) / maxKm) * 100}%` }} />
          ) : null}
          {runs.weekly.map((w, i) => {
            const other = Math.max(0, w.km - w.easyKm - w.hardKm)
            return (
              <div key={w.weekStart} className={`week-col${i === runs.weekly.length - 1 ? ' current' : ''}`}>
                <span className="mono week-val">{w.km ? Math.round(w.km) : ''}</span>
                <div className="week-stack" style={{ height: `${Math.max(1.5, (w.km / maxKm) * 100)}%`, animationDelay: `${i * 40}ms` }}>
                  {w.hardKm ? <span className="seg hard" style={{ flexGrow: w.hardKm }} /> : null}
                  {other ? <span className="seg other" style={{ flexGrow: other }} /> : null}
                  {w.easyKm ? <span className="seg easy" style={{ flexGrow: w.easyKm }} /> : null}
                  {!w.km ? <span className="seg other" style={{ flexGrow: 1 }} /> : null}
                </div>
              </div>
            )
          })}
        </div>
        <div className="week-labels">
          {runs.weekly.map((w) => <span key={w.weekStart} className="mono">{shortDate(w.weekStart).split(' ')[0]}</span>)}
        </div>
        <div className="legend">
          <span><i className="dot easy" />Easy (zones 1–2)</span>
          <span><i className="dot hard" />Hard (zones 3–5)</span>
          {runs.volumeBand ? <span><i className="dot band" />Usual range</span> : null}
        </div>
        {runs.volumeJump ? (
          <p className="muted" style={{ fontSize: 12 }}>Last week was {runs.volumeJump}% above your 3-week average. Keep this week similar before adding more.</p>
        ) : null}
      </Reveal>

      <Reveal className="card stack" aria-label="Easy running">
        <div className="easy-head">
          <svg className="ring" viewBox="0 0 44 44" width="52" height="52" aria-hidden="true">
            <circle cx="22" cy="22" r="18" className="ring-track" />
            <circle cx="22" cy="22" r="18" className="ring-fill" pathLength={1} style={{ ['--p' as string]: easyPct }} transform="rotate(-90 22 22)" />
          </svg>
          <div>
            <div className="label">Easy runs · 4 weeks</div>
            <div className="easy-count"><span className="mono">{runs.easyRunCount4w}</span> of <span className="mono">{runs.runCount4w}</span> runs</div>
          </div>
        </div>
        {runs.runCount4w > 0 && easyPct < 0.5 ? (
          <p className="muted" style={{ fontSize: 13 }}>
            Most of your runs sit in zones 3–5. Making one run a week slow and conversational builds the aerobic base that brings 5K and 10K times down, and it recovers faster around lifting.
          </p>
        ) : null}
        <ul className="run-list">
          {runs.summaries.map((r) => {
            const total = r.zones.reduce((a, b) => a + b, 0)
            return (
              <li key={r.id}>
                <div className="bar-head">
                  <span>{shortDate(r.date)} · <span className="mono">{r.km}</span> km{r.isEasy ? <span className="easy-tag">Easy</span> : null}</span>
                  <span className="mono">{formatPace(r.paceSPerKm)} /km · {r.avgHr ?? '–'} bpm</span>
                </div>
                {total > 0 ? (
                  <div className="zone-strip" aria-label={`Time in zones: ${r.zones.map((z, i) => `zone ${i + 1} ${Math.round((z / total) * 100)}%`).join(', ')}`}>
                    {r.zones.map((z, i) => (z > 0 ? <span key={i} className={ZONE_CLASS[i]} style={{ flexGrow: z, opacity: i === 0 || i === 3 ? 0.65 : 1 }} /> : null))}
                  </div>
                ) : <div className="zone-strip empty" aria-label="No heart-rate zones" />}
              </li>
            )
          })}
        </ul>
        <div className="legend">
          <span><i className="dot easy" />Zones 1–2</span>
          <span><i className="dot z3" />Zone 3</span>
          <span><i className="dot hard" />Zones 4–5</span>
        </div>
      </Reveal>
    </main>
  )
}
