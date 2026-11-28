import { redirect } from 'next/navigation'
import { TabBar } from '@/components/TabBar'
import { createClient } from '@/lib/supabase/server'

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

  const supabase = await createClient()
  const { error } = await supabase.from('body_measurements').insert({
    measured_at: new Date().toISOString(), source: 'manual',
    weight_kg: weight, body_fat_pct: fat, waist_cm: waist,
  })
  if (error) redirect('/body?error=' + encodeURIComponent(error.message))
  redirect('/body?saved=1')
}

function when(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

export default async function BodyPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { error, saved } = await searchParams
  const supabase = await createClient()
  const { data: recent } = await supabase
    .from('body_measurements').select('id,measured_at,source,weight_kg,body_fat_pct,waist_cm')
    .order('measured_at', { ascending: false }).limit(10)

  return (
    <>
      <main className="screen">
        <header className="header"><h1 className="display">Body</h1></header>
        <p className="muted">Weight and body fat arrive from the scale through the Shortcut. Use this for waist, or when the scale isn&apos;t synced.</p>
        <form action={saveBody} className="card stack">
          <div className="grid-3">
            <label className="field"><span className="label">Weight kg</span><input name="weight_kg" inputMode="decimal" /></label>
            <label className="field"><span className="label">Body fat %</span><input name="body_fat_pct" inputMode="decimal" /></label>
            <label className="field"><span className="label">Waist cm</span><input name="waist_cm" inputMode="decimal" /></label>
          </div>
          <button className="btn btn-primary" type="submit">Save</button>
          {error ? <p className="error" role="alert">{error}</p> : null}
          {saved ? <p className="muted" role="status">Saved.</p> : null}
        </form>

        <section className="card stack" aria-label="Recent entries">
          <div className="label">Recent</div>
          {(recent ?? []).length === 0 ? <p className="muted">No entries yet.</p> : (recent ?? []).map((r) => (
            <div key={r.id} className="bar-head" style={{ fontSize: 12 }}>
              <span>{when(r.measured_at)} · {r.source}</span>
              <span>
                {[r.weight_kg != null ? `${Number(r.weight_kg).toFixed(1)} kg` : null,
                  r.body_fat_pct != null ? `${Number(r.body_fat_pct).toFixed(1)}%` : null,
                  r.waist_cm != null ? `${Number(r.waist_cm).toFixed(1)} cm` : null].filter(Boolean).join(' · ')}
              </span>
            </div>
          ))}
        </section>
      </main>
      <TabBar current="today" />
    </>
  )
}
