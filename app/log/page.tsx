import { PageHeader } from '@/components/PageHeader'
import { LogMeal } from '@/components/LogMeal'
import { createClient } from '@/lib/supabase/server'
import { addDays, dayStartIso, formatHeaderDate, localDate } from '@/lib/dates'

export const dynamic = 'force-dynamic'

export default async function LogPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date: requested } = await searchParams
  const date = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested < localDate() ? requested : undefined
  const supabase = await createClient()
  const [{ data }, { data: recent }] = await Promise.all([
    supabase.from('saved_meals').select('id,name,kcal,protein_g')
      .order('use_count', { ascending: false }).order('name').limit(12),
    supabase.from('meals').select('id,eaten_at,description,kcal,protein_g')
      .not('description', 'is', null).gte('eaten_at', dayStartIso(addDays(localDate(), -14)))
      .order('eaten_at', { ascending: false }).limit(60),
  ])
  // Most recent copy of each meal you've eaten in the last two weeks, skipping ones saved as frequent.
  const savedNames = new Set((data ?? []).map((m) => m.name.toLowerCase()))
  const seen = new Set<string>()
  const today = localDate()
  const recentMeals = (recent ?? []).filter((m) => {
    const k = String(m.description).toLowerCase()
    if (seen.has(k) || savedNames.has(k)) return false
    seen.add(k)
    return true
  }).slice(0, 8).map((m) => {
    const d = localDate(new Date(m.eaten_at))
    return {
      id: m.id, name: m.description as string, kcal: Number(m.kcal), protein_g: Number(m.protein_g),
      when: d === today ? 'Today' : d === addDays(today, -1) ? 'Yesterday' : formatHeaderDate(d).toLowerCase().replace(/^\w|\s\w/g, (c) => c.toUpperCase()),
    }
  })

  return (
    <>
      <main className="screen">
        <PageHeader title="Log meal" meta={date ? `For ${formatHeaderDate(date).toLowerCase().replace(/^\w|\s\w/g, (c) => c.toUpperCase())}` : undefined} />
        <LogMeal savedMeals={data ?? []} recentMeals={recentMeals} date={date} />
      </main>
    </>
  )
}
