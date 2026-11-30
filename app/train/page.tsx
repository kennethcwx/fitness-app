import { createClient } from '@/lib/supabase/server'
import { getMuscleData, getRunData } from '@/lib/train'
import { TrainView } from '@/components/TrainView'

export const dynamic = 'force-dynamic'

export default async function TrainPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const { all } = await searchParams
  const supabase = await createClient()
  const [muscles, runs] = await Promise.all([getMuscleData(supabase, all ? 30 : 4), getRunData(supabase)])
  return <TrainView muscles={muscles} runs={runs} />
}
