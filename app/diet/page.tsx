import { TabBar } from '@/components/TabBar'
import { DeleteMeal } from '@/components/DeleteMeal'
import { createClient } from '@/lib/supabase/server'
import { addDays, dayStartIso, formatHeaderDate, localDate } from '@/lib/dates'
import { getToday } from '@/lib/today'

export const dynamic = 'force-dynamic'

function time(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Singapore', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

export default async function DietPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date: requested } = await searchParams
  const today = localDate()
  const date = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : today
  const supabase = await createClient()

  const [{ data: meals }, todayData] = await Promise.all([
    supabase.from('meals').select('id,eaten_at,description,photo_path,kcal,protein_g,carbs_g,fat_g,confidence,provider')
      .gte('eaten_at', dayStartIso(date)).lt('eaten_at', dayStartIso(addDays(date, 1)))
      .order('eaten_at', { ascending: true }),
    date === today ? getToday() : Promise.resolve(null),
  ])

  const paths = (meals ?? []).map((m) => m.photo_path).filter((p): p is string => !!p)
  const signed = paths.length
    ? (await supabase.storage.from('meal-photos').createSignedUrls(paths, 3600)).data ?? []
    : []
  const photoUrl = new Map(signed.map((s) => [s.path, s.signedUrl]))

  const totals = (meals ?? []).reduce(
    (a, m) => ({ kcal: a.kcal + Number(m.kcal), p: a.p + Number(m.protein_g), c: a.c + Number(m.carbs_g), f: a.f + Number(m.fat_g) }),
    { kcal: 0, p: 0, c: 0, f: 0 },
  )
  const t = todayData?.targets

  return (
    <>
      <main className="screen">
        <header className="header">
          <h1 className="display">Diet</h1>
          <nav className="chip-row" aria-label="Change day">
            <a className="chip" href={`/diet?date=${addDays(date, -1)}`} aria-label="Previous day">‹</a>
            <span className="mono" style={{ fontSize: 12 }}>{date === today ? 'TODAY' : formatHeaderDate(date)}</span>
            {date < today ? <a className="chip" href={`/diet?date=${addDays(date, 1)}`} aria-label="Next day">›</a> : null}
          </nav>
        </header>

        <section className="card totals" aria-label="Day totals">
          <div><div className="label">kcal</div><div className="big">{Math.round(totals.kcal)}</div><div className="sub">{t?.kcal ? `/ ${Math.round(t.kcal)}` : ''}</div></div>
          <div><div className="label">Protein</div><div className="big">{Math.round(totals.p)}g</div><div className="sub">{t?.protein_g ? `/ ${Math.round(t.protein_g)}` : ''}</div></div>
          <div><div className="label">Carbs</div><div className="big">{Math.round(totals.c)}g</div><div className="sub">{t?.carbs_g ? `/ ${Math.round(t.carbs_g)}` : ''}</div></div>
          <div><div className="label">Fat</div><div className="big">{Math.round(totals.f)}g</div><div className="sub">{t?.fat_g ? `/ ${Math.round(t.fat_g)}` : ''}</div></div>
        </section>

        {(meals ?? []).length === 0 ? (
          <section className="card"><p className="muted">No meals logged {date === today ? 'yet today' : 'on this day'}.</p></section>
        ) : (
          (meals ?? []).map((m) => (
            <section key={m.id} className="card meal-row">
              {m.photo_path && photoUrl.get(m.photo_path)
                ? <img src={photoUrl.get(m.photo_path)!} alt="" className="meal-thumb" />
                : <div className="meal-thumb placeholder" aria-hidden="true" />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 15 }}>{m.description || 'Meal'}</div>
                <div className="sub">{time(m.eaten_at)} · {Math.round(Number(m.kcal))} kcal · {Math.round(Number(m.protein_g))}g P</div>
              </div>
              <DeleteMeal id={m.id} name={m.description || 'meal'} />
            </section>
          ))
        )}

        <a href="/log" className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>
          Log a meal
        </a>
      </main>
      <TabBar current="diet" />
    </>
  )
}
