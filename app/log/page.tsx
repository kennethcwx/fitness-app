import { LogMeal } from '@/components/LogMeal'
import { createClient } from '@/lib/supabase/server'
import { formatHeaderDate, localDate } from '@/lib/dates'

export const dynamic = 'force-dynamic'

export default async function LogPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date: requested } = await searchParams
  const date = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested < localDate() ? requested : undefined
  const supabase = await createClient()
  const { data } = await supabase
    .from('saved_meals').select('id,name,kcal,protein_g')
    .order('use_count', { ascending: false }).order('name').limit(12)

  return (
    <>
      <main className="screen">
        <header className="header"><h1 className="display">Log meal</h1>{date ? <span className="sub" style={{ margin: 0 }}>For {formatHeaderDate(date)}</span> : null}</header>
        <LogMeal savedMeals={data ?? []} date={date} />
      </main>
    </>
  )
}
