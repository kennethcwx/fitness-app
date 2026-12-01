import Link from 'next/link'
import type { getTrends } from '@/lib/trends'
import { PageHeader } from '@/components/PageHeader'
import { TrendChart } from '@/components/TrendChart'
import { SegSwitch } from '@/components/SegSwitch'

const fmt = (n: number | null | undefined, d = 0) =>
  n == null ? '–' : n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d })
const signed = (n: number, d = 1, unit = '') => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${fmt(Math.abs(n), d)}${unit}`

type T = Awaited<ReturnType<typeof getTrends>>

function recompVerdict(r: NonNullable<T['recomp']>): { text: string; tone: 'good' | 'mixed' | 'watch' } {
  if (r.leanChange >= 0.2 && r.fatMassChange <= -0.2) return { text: 'Recomp is working: more lean mass, less fat.', tone: 'good' }
  if (r.fatMassChange <= -0.2) return { text: 'Fat is coming down. Keep protein high to hold onto muscle.', tone: 'good' }
  if (r.leanChange >= 0.2) return { text: 'Lean mass is up and fat is steady. Tighten calories slightly if you want fat to drop.', tone: 'mixed' }
  if (r.fatMassChange >= 0.3) return { text: 'Fat is creeping up. Check calories on rest days.', tone: 'watch' }
  return { text: 'Holding steady. Scale readings swing day to day, so judge this over a few more weeks.', tone: 'mixed' }
}

export function TrendsView({ t }: { t: T }) {
  const verdict = t.recomp ? recompVerdict(t.recomp) : null
  const fs = t.foodStats
  const per = t.view === 'week' ? 'week' : 'month'
  const span = t.view === 'week' ? '12 weeks' : '6 months'
  const fmtD = t.view === 'week' ? 'week' as const : 'month' as const
  const s = t.series
  const now = s.at(-1)!

  return (
    <main className="screen">
      <PageHeader title="Trends" meta={
        <SegSwitch label="Group by" value={t.view} options={[
          { value: 'week', label: 'Weekly', href: '/trends' },
          { value: 'month', label: 'Monthly', href: '/trends?view=month' },
        ]} />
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
          <span className="section-title">Weight · {per}ly average</span>
          <span className="sub" style={{ margin: 0 }}>Last 7 days <span className="mono">{fmt(t.latest.weight, 1)}</span> kg</span>
        </div>
        <TrendChart kind="line" label={`Average weight per ${per}, last ${span}`} unit="kg" decimals={1} band={t.band} dateFormat={fmtD}
          data={s.map((p) => ({ date: p.date, value: p.weight }))} />
        <div className="legend">
          <span><i className="key-line" />Average per {per}</span>
          <span><i className="dot band" />Your {t.band[0]}–{t.band[1]} kg range</span>
        </div>
      </section>

      <div className="grid-2">
        <section className="card stack mini-chart" aria-label="Body fat">
          <div className="label">Body fat</div>
          <div className="big">{fmt(t.latest.fat, 1)}<span className="unit-lc">%</span></div>
          <TrendChart kind="line" label={`Average body fat per ${per}`} unit="%" decimals={1} height={64} compact dateFormat={fmtD}
            data={s.map((p) => ({ date: p.date, value: p.fat }))} />
        </section>
        <section className="card stack mini-chart" aria-label="Waist">
          <div className="label">Waist</div>
          <div className="big">{t.latest.waist != null ? <>{fmt(t.latest.waist, 1)}<span className="unit-lc">cm</span></> : '–'}</div>
          {s.filter((p) => p.waist != null).length >= 2
            ? <TrendChart kind="line" label={`Waist per ${per}`} unit="cm" decimals={1} height={64} compact dateFormat={fmtD} data={s.map((p) => ({ date: p.date, value: p.waist }))} />
            : <p className="sub" style={{ margin: 0 }}>Measure once a week at the navel, before breakfast.</p>}
          <Link href="/body" className="text-link">Log waist or weight</Link>
        </section>
      </div>

      {/* ---------- Food ---------- */}
      <section className="card stack" aria-label="Calories">
        <div className="card-head">
          <span className="section-title">Calories · daily average</span>
          <span className="sub" style={{ margin: 0 }}>Logged <span className="mono">{fs.loggedDays}</span> of <span className="mono">{fs.totalDays}</span> days</span>
        </div>
        <TrendChart kind="bar" label={`Average calories per logged day, per ${per}, against target`} unit="kcal/day" overTarget dateFormat={fmtD}
          data={s.map((p) => ({ date: p.date, value: p.kcal, target: p.kcalTarget }))} />
        <div className="legend">
          <span><i className="dot fresh" />Within target</span>
          <span><i className="dot hard" />Over by 5%+</span>
          <span><i className="key-tick" />Average target</span>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>
          Each bar is the average of the days you logged that {per}. This {per} so far: <span className="mono">{fmt(now.kcal)}</span> kcal a day over <span className="mono">{now.loggedDays}</span> logged day{now.loggedDays === 1 ? '' : 's'}.
        </p>
      </section>

      <section className="card stack" aria-label="Protein">
        <div className="card-head">
          <span className="section-title">Protein · daily average</span>
          <span className="sub" style={{ margin: 0 }}>Hit on <span className="mono">{fs.proteinHit}</span> of <span className="mono">{fs.loggedDays}</span> logged days</span>
        </div>
        <TrendChart kind="bar" label={`Average protein per logged day, per ${per}, against target`} unit="g/day" dateFormat={fmtD}
          data={s.map((p) => ({ date: p.date, value: p.protein, target: p.proteinTarget }))} />
      </section>

      {/* ---------- Training ---------- */}
      <div className="grid-2">
        <section className="card stack mini-chart" aria-label="Lifting volume">
          <div className="label">Lift sets / {per}</div>
          <div className="big">{now.sets}</div>
          <TrendChart kind="bar" label={`Strength sets per ${per}`} unit="sets" height={64} compact dateFormat={fmtD}
            data={s.map((p) => ({ date: p.date, value: p.sets }))} />
        </section>
        <section className="card stack mini-chart" aria-label="Running volume">
          <div className="label" style={{ color: 'var(--alt)' }}>Run km / {per}</div>
          <div className="big">{fmt(now.km, 1)}</div>
          <TrendChart kind="bar" tone="alt" label={`Running km per ${per}`} unit="km" decimals={1} height={64} compact dateFormat={fmtD}
            data={s.map((p) => ({ date: p.date, value: p.km }))} />
        </section>
      </div>

      {/* ---------- Recovery ---------- */}
      <section className="card stack" aria-label="HRV">
        <div className="card-head">
          <span className="section-title">HRV · {per}ly average</span>
          <span className="sub" style={{ margin: 0 }}>Shaded: your normal range</span>
        </div>
        <TrendChart kind="line" tone="alt" label={`Average overnight HRV per ${per}, with normal range`} unit="ms" dateFormat={fmtD}
          data={s.map((p) => ({ date: p.date, value: p.hrv, low: p.hrvLow, high: p.hrvHigh }))} />
      </section>
      <section className="card stack" aria-label="Sleep">
        <div className="card-head">
          <span className="section-title">Sleep · nightly average</span>
          <span className="sub" style={{ margin: 0 }}>Line at 7 h</span>
        </div>
        <TrendChart kind="bar" tone="neutral" label={`Average sleep per night, per ${per}`} unit="h" decimals={1} refLine={7} dateFormat={fmtD}
          data={s.map((p) => ({ date: p.date, value: p.sleepH }))} />
      </section>
    </main>
  )
}
