import { createClient } from '@/lib/supabase/server'
import { getMuscleData, getRunData } from '@/lib/train'
import { TrainView } from '@/components/TrainView'

export const dynamic = 'force-dynamic'

export default async function TrainPage() {
  const supabase = await createClient()
  const [muscles, runs] = await Promise.all([getMuscleData(supabase), getRunData(supabase)])
  return <TrainView muscles={muscles} runs={runs} />
}
