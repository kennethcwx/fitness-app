import Link from 'next/link'
import type { getTrends } from '@/lib/trends'
import { PageHeader } from '@/components/PageHeader'
import { TrendChart } from '@/components/TrendChart'

const fmt = (n: number | null | undefined, d = 0) =>
  n == null ? '–' : n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d })
const signed = (n: number, d = 1, unit = '') => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${fmt(Math.abs(n), d)}${unit}`

function recompVerdict(r: NonNullable<Awaited<ReturnType<typeof getTrends>>['recomp']>): { text: string; tone: 'good' | 'mixed' | 'watch' } {
  if (r.leanChange >= 0.2 && r.fatMassChange <= -0.2) return { text: 'Recomp is working: more lean mass, less fat.', tone: 'good' }
  if (r.fatMassChange <= -0.2) return { text: 'Fat is coming down. Keep protein high to hold onto muscle.', tone: 'good' }
  if (r.leanChange >= 0.2) return { text: 'Lean mass is up and fat is steady. Tighten calories slightly if you want fat to drop.', tone: 'mixed' }
  if (r.fatMassChange >= 0.3) return { text: 'Fat is creeping up. Check calories on rest days.', tone: 'watch' }
  return { text: 'Holding steady. Scale readings swing day to day, so judge this over a few more weeks.', tone: 'mixed' }
}

export function TrendsView({ t }: { t: Awaited<ReturnType<typeof getTrends>> }) {
  const rangeDays = t.rangeDays
  const verdict = t.recomp ? recompVerdict(t.recomp) : null
  const fs = t.foodStats

  return (
    <main className="screen">
      <PageHeader title="Trends" meta={
        <span className="seg-switch" role="group" aria-label="Range">
          <Link href="/trends?range=30" className={rangeDays === 30 ? 'on' : ''} aria-current={rangeDays === 30 ? 'page' : undefined}>30 days</Link>
          <Link href="/trends" className={rangeDays === 90 ? 'on' : ''} aria-current={rangeDays === 90 ? 'page' : undefined}>90 days</Link>
        </span>
      } />

      {/* ---------- Recomp check ---------- */}
      <section className={`hero recomp ${verdict?.tone ?? ''}`} aria-label="Recomp check">
        <div className="label">Recomp check · last 4 weeks</div>
        {t.recomp ? (
          <>
            <p className="recomp-verdict">{verdict!.text}</p>
            <dl className="recomp-grid">
              <div><dt>Lean mass</dt><dd className={t.recomp.leanChange >= 0 ? 'up-good' : 'down-bad'}>{signed(t.recomp.leanChange, 1, ' kg')}</dd></div>
              <div><dt>Fat mass</dt><dd className={t.recomp.fatMassChange <= 0 ? 'up-good' : 'down-bad'}>{signed(t.recomp.fatMassChange, 1, ' kg')}</dd></div>
              <div><dt>Weight</dt><dd>{fmt(t.recomp.weight, 1)} <span className="dd-unit">kg</span> <span className="dd-delta">{signed(t.recomp.weightChange)}</span></dd></div>
              <div><dt>Body fat</dt><dd>{fmt(t.recomp.fatPct, 1)} <span className="dd-unit">%</span> <span className="dd-delta">{signed(t.recomp.fatPctChange)}</span></dd></div>
            </dl>
          </>
        ) : (
          <p className="hero-advice">Needs scale readings from this week and four weeks ago. Keep weighing in through the Shortcut and this fills in.</p>
        )}
      </section>

      {/* ---------- Body ---------- */}
      <section className="card stack" aria-label="Weight">
        <div className="card-head">
          <span className="section-title">Weight</span>
          <span className="sub" style={{ margin: 0 }}>7-day average <span className="mono">{fmt(t.latest.weight, 1)}</span> kg</span>
        </div>
        <TrendChart kind="line" label={`Weight, 7-day average, last ${rangeDays} days`} unit="kg" decimals={1} band={t.band}
          data={t.weight.avg7.map((p, i) => ({ ...p, dot: t.weight.daily[i].value }))} />
        <div className="legend">
          <span><i className="key-line" />7-day average</span>
          <span><i className="dot recent" />Readings</span>
          <span><i className="dot band" />Your {t.band[0]}–{t.band[1]} kg range</span>
        </div>
      </section>

      <div className="grid-2">
        <section className="card stack mini-chart" aria-label="Body fat">
          <div className="label">Body fat</div>
          <div className="big">{fmt(t.latest.fat, 1)}<span className="unit-lc">%</span></div>
          <TrendChart kind="line" label="Body fat, 7-day average" unit="%" decimals={1} height={64} compact data={t.fat} />
        </section>
        <section className="card stack mini-chart" aria-label="Waist">
          <div className="label">Waist</div>
          <div className="big">{t.latest.waist != null ? <>{fmt(t.latest.waist, 1)}<span className="unit-lc">cm</span></> : '–'}</div>
          {t.waist.length >= 2
            ? <TrendChart kind="line" label="Waist measurements" unit="cm" decimals={1} height={64} compact data={t.waist} />
            : <p className="sub" style={{ margin: 0 }}>Measure once a week at the navel, before breakfast. It shows fat loss the scale can hide.</p>}
          <Link href="/body" className="text-link">Log waist or weight</Link>
        </section>
      </div>

      {/* ---------- Food ---------- */}
      <section className="card stack" aria-label="Calories">
        <div className="card-head">
          <span className="section-title">Calories · 4 weeks</span>
          <span className="sub" style={{ margin: 0 }}>Logged <span className="mono">{fs.loggedDays}</span> of <span className="mono">{fs.totalDays}</span> days</span>
        </div>
        <TrendChart kind="bar" label="Calories per day against target, last 4 weeks" unit="kcal" overTarget
          data={t.food.map((f) => ({ date: f.date, value: f.logged ? f.kcal : null, target: f.kcalTarget }))} />
        <div className="legend">
          <span><i className="dot fresh" />Within target</span>
          <span><i className="dot hard" />Over by 5%+</span>
          <span><i className="key-tick" />Day&apos;s target</span>
        </div>
        {fs.avgKcal != null ? (
          <p className="muted" style={{ fontSize: 13 }}>
            On logged days you averaged <span className="mono">{fmt(fs.avgKcal)}</span> kcal against <span className="mono">{fmt(fs.avgKcalTarget)}</span>.
            {fs.loggedDays < fs.totalDays * 0.7 ? ' Days you don’t log aren’t counted, so the average is only as good as your logging.' : ''}
          </p>
        ) : null}
      </section>

      <section className="card stack" aria-label="Protein">
        <div className="card-head">
          <span className="section-title">Protein · 4 weeks</span>
          <span className="sub" style={{ margin: 0 }}>Hit on <span className="mono">{fs.proteinHit}</span> of <span className="mono">{fs.loggedDays}</span> logged days</span>
        </div>
        <TrendChart kind="bar" label="Protein per day against target, last 4 weeks" unit="g"
          data={t.food.map((f) => ({ date: f.date, value: f.logged ? f.protein : null, target: f.proteinTarget }))} />
      </section>

      {/* ---------- Training ---------- */}
      <div className="grid-2">
        <section className="card stack mini-chart" aria-label="Lifting volume">
          <div className="label">Lift sets / week</div>
          <div className="big">{t.training.at(-1)!.sets}</div>
          <TrendChart kind="bar" label="Strength sets per week, last 8 weeks" unit="sets" height={64} compact dateFormat="week"
            data={t.training.map((w) => ({ date: w.weekStart, value: w.sets }))} />
        </section>
        <section className="card stack mini-chart" aria-label="Running volume">
          <div className="label" style={{ color: 'var(--alt)' }}>Run km / week</div>
          <div className="big">{fmt(t.training.at(-1)!.km, 1)}</div>
          <TrendChart kind="bar" tone="alt" label="Running km per week, last 8 weeks" unit="km" decimals={1} height={64} compact dateFormat="week"
            data={t.training.map((w) => ({ date: w.weekStart, value: w.km }))} />
        </section>
      </div>

      {/* ---------- Recovery ---------- */}
      <section className="card stack" aria-label="HRV">
        <div className="card-head">
          <span className="section-title">HRV · 4 weeks</span>
          <span className="sub" style={{ margin: 0 }}>Shaded: your normal range</span>
        </div>
        <TrendChart kind="line" tone="alt" label="Overnight HRV with normal range, last 4 weeks" unit="ms" data={t.recovery.map((r) => ({ date: r.date, value: r.hrv, low: r.low, high: r.high }))} />
      </section>
      <section className="card stack" aria-label="Sleep">
        <div className="card-head">
          <span className="section-title">Sleep · 4 weeks</span>
          <span className="sub" style={{ margin: 0 }}>Line at 7 h</span>
        </div>
        <TrendChart kind="bar" tone="neutral" label="Hours of sleep per night, last 4 weeks" unit="h" decimals={1} refLine={7}
          data={t.recovery.map((r) => ({ date: r.date, value: r.sleepH }))} />
      </section>
    </main>
  )
}
