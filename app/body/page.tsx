import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getBodyRecent } from '@/lib/trends'
import { PageHeader } from '@/components/PageHeader'
import { TrendChart } from '@/components/TrendChart'
import { FlashToast } from '@/components/FlashToast'

export const dynamic = 'force-dynamic'

async function saveBody(formData: FormData) {
  'use server'
  const num = (k: string) => {
    const v = String(formData.get(k) ?? '').replace(',', '.').trim()
    return v === '' || Number.isNaN(Number(v)) ? null : Number(v)
  }
  const weight = num('weight_kg')
  const fat = num('body_fat_pct')
  const waist = num('waist_cm')
  if (weight == null && fat == null && waist == null) redirect('/body?error=' + encodeURIComponent('Enter at least one value.'))
  if ((weight != null && (weight < 30 || weight > 200)) || (fat != null && (fat < 3 || fat > 60)) || (waist != null && (waist < 40 || waist > 200))) {
    redirect('/body?error=' + encodeURIComponent('That number looks off. Check the units: kg, % and cm.'))
  }

  const supabase = await createClient()
  const { error } = await supabase.from('body_measurements').insert({
    measured_at: new Date().toISOString(), source: 'manual',
    weight_kg: weight, body_fat_pct: fat, waist_cm: waist,
  })
  if (error) redirect('/body?error=' + encodeURIComponent(error.message))
  const saved = [weight != null ? `${weight} kg` : null, fat != null ? `${fat}%` : null, waist != null ? `${waist} cm waist` : null].filter(Boolean).join(', ')
  redirect('/body?saved=' + encodeURIComponent(saved))
}

function when(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Singapore', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}
const fmt = (n: number | null | undefined, d = 1) => (n == null ? '–' : Number(n).toFixed(d))

export default async function BodyPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { error, saved } = await searchParams
  const supabase = await createClient()
  const [trends, { data: recent }] = await Promise.all([
    getBodyRecent(supabase, 30),
    supabase.from('body_measurements').select('id,measured_at,source,weight_kg,body_fat_pct,waist_cm')
      .order('measured_at', { ascending: false }).limit(12),
  ])
  const l = trends.latest
  // Big number = your latest reading; the 7-day average (the chart line) sits underneath.
  const lastW = (recent ?? []).find((r) => r.weight_kg != null)
  const lastF = (recent ?? []).find((r) => r.body_fat_pct != null)
  const latestDay = (iso?: string) => iso ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short' }).format(new Date(iso)) : null

  return (
    <main className="screen">
      <PageHeader title="Body" meta="Scale syncs through your Shortcut" />
      {saved ? <FlashToast message={`Saved ${saved}`} /> : null}

      <section className="grid-3 body-stats" aria-label="Latest">
        <div className="card">
          <div className="label">Weight{lastW ? ` · ${latestDay(lastW.measured_at)}` : ''}</div>
          <div className="big">{fmt(lastW?.weight_kg ?? l.weight)}<span className="unit-lc">kg</span></div>
          {l.weight != null ? <div className="stat-sub">7-day avg {fmt(l.weight)}</div> : null}
        </div>
        <div className="card">
          <div className="label">Body fat{lastF ? ` · ${latestDay(lastF.measured_at)}` : ''}</div>
          <div className="big">{fmt(lastF?.body_fat_pct ?? l.fat)}<span className="unit-lc">%</span></div>
          {l.fat != null ? <div className="stat-sub">7-day avg {fmt(l.fat)}</div> : null}
        </div>
        <div className="card"><div className="label">Waist</div><div className="big">{fmt(l.waist)}<span className="unit-lc">cm</span></div></div>
      </section>

      <section className="card stack" aria-label="Weight, last 30 days">
        <div className="section-title">Weight · 30 days <span className="muted" style={{ fontWeight: 500 }}>dots: readings · line: 7-day average</span></div>
        <TrendChart kind="line" label="Weight, 7-day average, last 30 days" unit="kg" decimals={1} band={trends.band}
          data={trends.chart} />
      </section>

      <form action={saveBody} className="card stack" aria-label="Log a measurement">
        <div className="section-title">Log a measurement</div>
        <p className="muted" style={{ fontSize: 13 }}>Weight and body fat come from the scale. Add your waist once a week, or a reading when the scale didn&apos;t sync.</p>
        <div className="grid-3">
          <label className="field"><span className="field-label">Waist</span><span className="input-unit"><input name="waist_cm" inputMode="decimal" placeholder="80.0" /><span>cm</span></span></label>
          <label className="field"><span className="field-label">Weight</span><span className="input-unit"><input name="weight_kg" inputMode="decimal" placeholder={l.weight ? String(l.weight) : '67.5'} /><span>kg</span></span></label>
          <label className="field"><span className="field-label">Body fat</span><span className="input-unit"><input name="body_fat_pct" inputMode="decimal" placeholder={l.fat ? String(l.fat) : '16.0'} /><span>%</span></span></label>
        </div>
        <button className="btn btn-primary" type="submit">Save</button>
        {error ? <p className="error" role="alert">{error}</p> : null}
      </form>

      <section className="card" aria-label="Recent entries">
        <div className="section-title" style={{ marginBottom: 4 }}>Recent</div>
        {(recent ?? []).length === 0 ? <p className="muted">No entries yet.</p> : (
          <ul className="entry-list">
            {(recent ?? []).map((r) => (
              <li key={r.id}>
                <div>
                  <div className="entry-when">{when(r.measured_at)}</div>
                  <div className="sub" style={{ marginTop: 0 }}>{r.source === 'manual' ? 'Entered by you' : 'From your scale'}</div>
                </div>
                <div className="entry-vals mono">
                  {[r.weight_kg != null ? `${fmt(r.weight_kg)} kg` : null, r.body_fat_pct != null ? `${fmt(r.body_fat_pct)}%` : null,
                    r.waist_cm != null ? `${fmt(r.waist_cm)} cm` : null].filter(Boolean).join(' · ')}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}
