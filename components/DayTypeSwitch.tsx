'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { setDayType } from '@/app/diet/actions'
import { showToast } from '@/lib/toast'

const LABEL = { rest: 'Rest day', lift: 'Lift day', run: 'Run day', both: 'Run + lift day' } as const

// The day type as a tappable pill. Changing it changes the day's targets.
export function DayTypeSwitch({ date, dayType, overridden }: { date: string; dayType: keyof typeof LABEL; overridden: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <label className={`daytype${pending ? ' pending' : ''}`}>
      <span>{LABEL[dayType]}</span>
      <span aria-hidden="true" className="daytype-caret">▾</span>
      <select aria-label="Day type" value={overridden ? dayType : 'auto'} disabled={pending}
        onChange={(e) => {
          const v = e.target.value
          start(async () => {
            const res = await setDayType(date, v)
            if (res.ok) {
              showToast(v === 'auto' ? 'Day type follows your Garmin activities' : `Set to ${LABEL[v as keyof typeof LABEL].toLowerCase()}`, 'success')
              router.refresh()
            } else showToast('Couldn’t change the day type. Try again.', 'error')
          })
        }}>
        <option value="auto">Auto: from Garmin ({LABEL[dayType].toLowerCase()})</option>
        <option value="rest">Rest day</option>
        <option value="lift">Lift day</option>
        <option value="run">Run day</option>
        <option value="both">Run + lift day</option>
      </select>
    </label>
  )
}
