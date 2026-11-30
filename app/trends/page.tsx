import { createClient } from '@/lib/supabase/server'
import { getTrends } from '@/lib/trends'
import { TrendsView } from '@/components/TrendsView'

export const dynamic = 'force-dynamic'

export default async function TrendsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range } = await searchParams
  const supabase = await createClient()
  return <TrendsView t={await getTrends(supabase, range === '30' ? 30 : 90)} />
}
