'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isOwnerSession } from '@/lib/auth'
import { DAY_TYPES, type DayType } from '@/lib/targets'

// Set (or clear, with 'auto') the day type for one date. Targets follow it.
export async function setDayType(date: string, value: string) {
  if (!(await isOwnerSession())) return { ok: false }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false }
  const supabase = await createClient()
  if (value === 'auto') await supabase.from('day_overrides').delete().eq('date', date)
  else if (DAY_TYPES.includes(value as DayType)) await supabase.from('day_overrides').upsert({ date, day_type: value }, { onConflict: 'date' })
  else return { ok: false }
  revalidatePath('/diet')
  revalidatePath('/')
  return { ok: true }
}
