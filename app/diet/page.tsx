import { createClient } from '@/lib/supabase/server'
import { localDate } from '@/lib/dates'
import { getDietDay } from '@/lib/diet'
import { DietView } from '@/components/DietView'

export const dynamic = 'force-dynamic'

export default async function DietPage({ searchParams }: { searchParams: Promise<{ date?: string; new?: string }> }) {
  const { date: requested, new: newId } = await searchParams
  const today = localDate()
  const date = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested <= today ? requested : today
  const supabase = await createClient()
  return <DietView day={await getDietDay(supabase, date)} newId={newId ?? null} />
}
