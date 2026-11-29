import { redirect } from 'next/navigation'
import { TabBar } from '@/components/TabBar'
import { createClient } from '@/lib/supabase/server'
import { refreshSuggestedTargets, DAY_TYPES, type DayType, type TargetBasis } from '@/lib/targets'
import { localDate } from '@/lib/dates'

export const dynamic = 'force-dynamic'

const LABEL: Record<DayType, string> = { run: 'Run day', lift: 'Lift day', both: 'Run + lift', rest: 'Rest day' }

async function saveTarget(formData: FormData) {
  'use server'
  const dayType = String(formData.get('day_type')) as DayType
  if (!DAY_TYPES.includes(dayType)) redirect('/targets')
  const n = (k: string) => {
    const v = Number(String(formData.get(k) ?? '').trim())
    return Number.isFinite(v) && v >= 0 ? Math.round(v) : null
  }
  const supabase = await createClient()
  await supabase.from('targets').upsert({
    day_type: dayType, kcal: n('kcal'), protein_g: n('protein_g'), carbs_g: n('carbs_g'), fat_g: n('fat_g'),
    overridden: true, updated_at: new Date().toISOString(),
  }, { onConflict: 'day_type' })
  redirect('/targets?saved=' + dayType)
}

async function resetTarget(formData: FormData) {
  'use server'
  const dayType = String(formData.get('day_type'))
  const supabase = await createClient()
  await supabase.from('targets').update({ overridden: false }).eq('day_type', dayType)
  await refreshSuggestedTargets(supabase)
  redirect('/targets')
}

async function recalculate() {
  'use server'
  const supabase = await createClient()
  await refreshSuggestedTargets(supabase)
  redirect('/targets?recalculated=1')
}

async function setToday(formData: FormData) {
  'use server'
  const value = String(formData.get('day_type'))
  const supabase = await createClient()
  const date = localDate()
  if (value === 'auto') await supabase.from('day_overrides').delete().eq('date', date)
  else if (DAY_TYPES.includes(value as DayType)) {
    await supabase.from('day_overrides').upsert({ date, day_type: value }, { onConflict: 'date' })
  }
  redirect('/')
}

export default async function TargetsPage({ searchParams }: { searchParams: Promise<{ saved?: string; recalculated?: string }> }) {
  const { saved, recalculated } = await searchParams
  const supabase = await createClient()
  // First visit: nothing calculated yet, so work out suggestions now.
  const { data: existing } = await supabase.from('targets').select('kcal')
  if (!(existing ?? []).some((r) => r.kcal != null)) await refreshSuggestedTargets(supabase)

  const [{ data: rows }, { data: basisRow }, { data: override }] = await Promise.all([
    supabase.from('targets').select('*'),
    supabase.from('settings').select('value').eq('key', 'targets_basis').maybeSingle(),
    supabase.from('day_overrides').select('day_type').eq('date', localDate()).maybeSingle(),
  ])
  const byType = new Map((rows ?? []).map((r) => [r.day_type as DayType, r]))
  const basis = basisRow?.value as TargetBasis | undefined

  return (
    <>
      <main className="screen">
        <header className="header"><h1 className="display">Targets</h1></header>

        <section className="card stack" aria-label="Today's day type">
          <div className="label">Today is a…</div>
          <form action={setToday} className="chip-row">
            {DAY_TYPES.map((t) => (
              <button key={t} name="day_type" value={t} className={`chip${override?.day_type === t ? ' active' : ''}`}>{LABEL[t]}</button>
            ))}
            <button name="day_type" value="auto" className={`chip${!override ? ' active' : ''}`}>Auto</button>
          </form>
          <p className="muted" style={{ fontSize: 12 }}>Auto uses what you&apos;ve done today on your Garmin. Set it in the morning if you know your plan.</p>
        </section>

        {DAY_TYPES.map((t) => {
          const r = byType.get(t)
          return (
            <form key={t} action={saveTarget} className="card stack">
              <input type="hidden" name="day_type" value={t} />
              <div className="bar-head" style={{ alignItems: 'baseline' }}>
                <span className="display" style={{ fontSize: 22 }}>{LABEL[t]}</span>
                <span className="label">{r?.overridden ? 'Set by you' : 'Suggested'}</span>
              </div>
              <div className="item-macros">
                <label className="macro-field"><span className="label">kcal</span><input name="kcal" inputMode="numeric" defaultValue={r?.kcal ?? ''} /></label>
                <label className="macro-field"><span className="label">Protein g</span><input name="protein_g" inputMode="numeric" defaultValue={r?.protein_g ?? ''} /></label>
                <label className="macro-field"><span className="label">Carbs g</span><input name="carbs_g" inputMode="numeric" defaultValue={r?.carbs_g ?? ''} /></label>
                <label className="macro-field"><span className="label">Fat g</span><input name="fat_g" inputMode="numeric" defaultValue={r?.fat_g ?? ''} /></label>
              </div>
              <div className="chip-row">
                <button className="chip" type="submit">Save</button>
                {r?.overridden ? <button className="chip" formAction={resetTarget}>Use suggested</button> : null}
                {saved === t ? <span className="muted" role="status" style={{ fontSize: 12 }}>Saved</span> : null}
              </div>
            </form>
          )
        })}

        <section className="card stack" aria-label="How targets are worked out">
          <div className="label">How these are worked out</div>
          {basis ? (
            <>
              <p className="muted" style={{ fontSize: 13 }}>
                Weight {basis.weightKg} kg ({basis.weightSource}). Protein 2.0 g/kg and fat 0.9 g/kg every day; carbs fill the rest.
              </p>
              <p className="muted" style={{ fontSize: 13 }}>
                Garmin daily burn, last 60 days: {DAY_TYPES.map((t) =>
                  `${LABEL[t].toLowerCase()} ${basis.burn[t].avgKcal ? Math.round(basis.burn[t].avgKcal!) : '–'} kcal (${basis.burn[t].days} days)`).join(', ')}.
                Training days are set at that burn; rest days 8% below it, for a slow recomp.
              </p>
            </>
          ) : <p className="muted">Not calculated yet.</p>}
          <form action={recalculate}><button className="btn" type="submit">Recalculate now</button></form>
          {recalculated ? <p className="muted" role="status" style={{ fontSize: 12 }}>Updated.</p> : null}
        </section>
      </main>
      <TabBar current="diet" />
    </>
  )
}
