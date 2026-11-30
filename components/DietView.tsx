import { PageHeader } from '@/components/PageHeader'
import Link from 'next/link'
import { addDays } from '@/lib/dates'
import { mealSlot, type getDietDay, type MealView } from '@/lib/diet'
import { MealRow } from '@/components/MealRow'
import { Reveal } from '@/components/Reveal'
import { DayTypeSwitch } from '@/components/DayTypeSwitch'

const fmt = (n: number) => Math.round(n).toLocaleString('en-US')

function dayLabel(date: string, today: string): string {
  if (date === today) return 'Today'
  if (date === addDays(today, -1)) return 'Yesterday'
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' }).format(new Date(date + 'T00:00:00Z'))
}

function Ring({ value, target, size, stroke, className = '' }: { value: number; target: number | null; size: number; stroke: number; className?: string }) {
  const r = (size - stroke) / 2
  const p = target ? Math.min(1, value / target) : 0
  const over = target != null && value > target * 1.05
  return (
    <svg className={`ring ${className}`} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" style={{ strokeWidth: stroke }} />
      {p > 0 ? (
        <circle cx={size / 2} cy={size / 2} r={r} pathLength={1} transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className={`ring-fill ${over ? 'over' : 'fuel'}`} style={{ strokeWidth: stroke, ['--p' as string]: p }} />
      ) : null}
    </svg>
  )
}

function MacroBar({ name, value, target, unit = 'g', tone }: { name: string; value: number; target: number | null; unit?: string; tone: 'p' | 'c' | 'f' }) {
  const over = target != null && value > target * 1.05
  return (
    <div className="bar-row">
      <div className="bar-head"><span><i className={`dot ${tone}`} /> {name}</span><span className={over ? 'over' : ''}>{fmt(value)}{target ? ` / ${fmt(target)}` : ''} {unit}</span></div>
      <div className={`bar grow ${tone}${over ? ' over' : ''}`}><span style={{ width: `${target ? Math.min(100, (value / target) * 100) : 0}%` }} /></div>
    </div>
  )
}

export function DietView({ day }: { day: Awaited<ReturnType<typeof getDietDay>> }) {
  const { date, today } = day
  const { totals, targets: t } = day
  const isToday = date === today
  const left = t.kcal != null ? Math.round(t.kcal - totals.kcal) : null
  const proteinLeft = t.protein_g != null ? Math.round(t.protein_g - totals.protein) : null

  const groups = new Map<string, MealView[]>()
  for (const m of day.meals) groups.set(mealSlot(m.eatenAt), [...(groups.get(mealSlot(m.eatenAt)) ?? []), m])

  const prevWeek = addDays(day.week[0].date, -1)
  const nextWeek = addDays(day.week[6].date, 1)

  return (
    <main className="screen">
      <PageHeader title="Diet" meta={dayLabel(date, today)} />

      <nav className="card week-strip" aria-label="Pick a day">
        <Link href={`/diet?date=${prevWeek}`} className="week-arrow" aria-label="Previous week">‹</Link>
        <div className="week-days">
          {day.week.map((d) => {
            const wd = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'narrow' }).format(new Date(d.date + 'T00:00:00Z'))
            const inner = (
              <>
                <span className="wd">{wd}</span>
                <span className="wd-ring">
                  <Ring value={d.kcal} target={d.targetKcal} size={34} stroke={3.5} />
                  <span className="wd-num mono">{Number(d.date.slice(8))}</span>
                </span>
                <span className={`wd-dot${d.date === today ? ' today' : ''}`} />
              </>
            )
            return d.future
              ? <span key={d.date} className="wd-cell future" aria-hidden="true">{inner}</span>
              : <Link key={d.date} href={`/diet?date=${d.date}`} className={`wd-cell${d.date === date ? ' selected' : ''}`}
                  aria-label={`${d.date}: ${d.kcal} kcal`} aria-current={d.date === date ? 'date' : undefined}>{inner}</Link>
          })}
        </div>
        {nextWeek <= today
          ? <Link href={`/diet?date=${nextWeek}`} className="week-arrow" aria-label="Next week">›</Link>
          : <span className="week-arrow disabled" aria-hidden="true">›</span>}
      </nav>

      <Reveal className="card fuel-card" aria-label="Day totals">
        <div className="fuel-top">
          <div className="fuel-ring">
            <Ring value={totals.kcal} target={t.kcal} size={112} stroke={10} />
            <div className="fuel-ring-text">
              <span className="fuel-ring-num mono">{left != null ? fmt(Math.abs(left)) : fmt(totals.kcal)}</span>
              <span className="fuel-ring-label">{left == null ? 'kcal' : left >= 0 ? 'kcal left' : 'kcal over'}</span>
            </div>
          </div>
          <div className="fuel-side">
            <div className="label">Eaten</div>
            <div className="big">{fmt(totals.kcal)}<span className="unit-lc">kcal</span></div>
            <div className="sub">{t.kcal ? <>of <span className="mono">{fmt(t.kcal)}</span> kcal</> : 'No target yet'}</div>
            <DayTypeSwitch date={date} dayType={t.dayType} overridden={day.dayTypeOverridden} />
            {proteinLeft != null ? (
              <p className="fuel-note">
                {proteinLeft > 0
                  ? (isToday ? <><span className="mono">{proteinLeft}</span> g protein to go</> : <>Protein short by <span className="mono">{proteinLeft}</span> g</>)
                  : 'Protein target hit'}
              </p>
            ) : null}
          </div>
        </div>
        <div className="stack" style={{ gap: 10 }}>
          <MacroBar name="Protein" tone="p" value={totals.protein} target={t.protein_g} />
          <MacroBar name="Carbs" tone="c" value={totals.carbs} target={t.carbs_g} />
          <MacroBar name="Fat" tone="f" value={totals.fat} target={t.fat_g} />
        </div>
      </Reveal>

      {day.meals.length === 0 ? (
        <section className="card empty-day">
          <p className="section-title" style={{ margin: 0 }}>{isToday ? 'Nothing logged yet' : 'Nothing logged this day'}</p>
          <p className="muted">{isToday ? 'Snap your next plate or type what you ate. It takes about ten seconds.' : 'If you remember what you ate, you can still add it to this day.'}</p>
        </section>
      ) : (
        [...groups.entries()].map(([slot, meals]) => (
          <section key={slot} className="meal-group" aria-label={slot}>
            <div className="meal-group-head">
              <span className="label">{slot}</span>
              <span className="mono sub" style={{ margin: 0 }}>{fmt(meals.reduce((a, m) => a + m.kcal, 0))} kcal</span>
            </div>
            <ul className="card meal-list">
              {meals.map((m) => <MealRow key={m.id} meal={m} isToday={isToday} />)}
            </ul>
          </section>
        ))
      )}

      <Link href={isToday ? '/log' : `/log?date=${date}`} className="btn btn-primary btn-link">
        {isToday ? 'Log a meal' : `Add a meal to ${dayLabel(date, today)}`}
      </Link>
      <Link href="/targets" className="text-link" style={{ alignSelf: 'center' }}>Change targets</Link>
    </main>
  )
}
