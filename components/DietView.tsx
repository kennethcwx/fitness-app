import { RefreshWhile } from '@/components/RefreshWhile'
import { ProgressBar, ProgressRing, GoalCheck } from '@/components/Progress'
import { PageHeader } from '@/components/PageHeader'
import Link from 'next/link'
import { addDays } from '@/lib/dates'
import { mealSlot, type getDietDay, type MealView } from '@/lib/diet'
import { MealRow } from '@/components/MealRow'
import { Reveal } from '@/components/Reveal'
import { WeekStrip } from '@/components/WeekStrip'
import { EmptyState } from '@/components/EmptyState'
import { Cookie, Moon, Sun, Sunrise, UtensilsCrossed } from 'lucide-react'

const SLOT_ICON = { Breakfast: Sunrise, Lunch: Sun, Snacks: Cookie, Dinner: Moon } as const
import { DayTypeSwitch } from '@/components/DayTypeSwitch'

const fmt = (n: number) => Math.round(n).toLocaleString('en-US')

function dayLabel(date: string, today: string): string {
  if (date === today) return 'Today'
  if (date === addDays(today, -1)) return 'Yesterday'
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' }).format(new Date(date + 'T00:00:00Z'))
}

function MacroBar({ name, value, target, unit = 'g', tone }: { name: string; value: number; target: number | null; unit?: string; tone: 'p' | 'c' | 'f' }) {
  const over = target != null && value > target * 1.05
  return (
    <div className="bar-row">
      <div className="bar-head"><span><i className={`dot ${tone}`} /> {name}</span><span className={over ? 'over' : ''}>
        {tone === 'p' ? <GoalCheck storageKey="diet-p" value={value} target={target} /> : null}
        {fmt(value)}{target ? ` / ${fmt(target)}` : ''} {unit}</span></div>
      <ProgressBar storageKey={`diet-${tone}`} label={name} value={value} target={target} tone={tone} over={over} />
    </div>
  )
}

export function DietView({ day, newId = null }: { day: Awaited<ReturnType<typeof getDietDay>>; newId?: string | null }) {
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

      <WeekStrip week={day.week} date={date} today={today} prevWeek={prevWeek} nextWeek={nextWeek} />

      <Reveal className="card fuel-card" aria-label="Day totals">
        <div className="fuel-top">
          <div className="fuel-ring">
            <ProgressRing storageKey="diet-kcal" value={totals.kcal} target={t.kcal} size={112} stroke={10} />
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
        <section className="card">
          <EmptyState icon={UtensilsCrossed}
            title={isToday ? 'Nothing logged yet today' : 'Nothing logged this day'}
            body={isToday ? 'Snap your plate or type what you ate. It takes about ten seconds.' : 'If you remember what you ate, you can still add it to this day.'} />
        </section>
      ) : (
        [...groups.entries()].map(([slot, meals]) => (
          <section key={slot} className="meal-group" aria-label={slot}>
            <div className="meal-group-head">
              <span className="meal-slot">{(() => { const I = SLOT_ICON[slot as keyof typeof SLOT_ICON]; return <I size={14} aria-hidden="true" /> })()}{slot}</span>
              <span className="mono sub" style={{ margin: 0 }}>{fmt(meals.reduce((a, m) => a + m.kcal, 0))} kcal</span>
            </div>
            <ul className="card meal-list">
              {meals.map((m) => <MealRow key={m.id} meal={m} isToday={isToday} highlight={m.id === newId} />)}
              <RefreshWhile active={meals.some((m) => m.status === 'estimating')} />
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
