import { TabBar } from '@/components/TabBar'
import { LogMeal } from '@/components/LogMeal'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export default async function LogPage() {
  const supabase = await createClient()
  const { data } = await supabase
    .from('saved_meals').select('id,name,kcal,protein_g')
    .order('use_count', { ascending: false }).order('name').limit(12)

  return (
    <>
      <main className="screen">
        <header className="header"><h1 className="display">Log meal</h1></header>
        <LogMeal savedMeals={data ?? []} />
      </main>
      <TabBar current="diet" />
    </>
  )
}
