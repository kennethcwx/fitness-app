'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Ring } from '@/components/Ring'
import { useSlidingIndicator } from '@/components/SlidingIndicator'
import type { DaySlot } from '@/lib/diet'

// This week's days with a calorie ring each. The highlight glides to the day
// you tap while that day loads.
export function WeekStrip({ week, date, today, prevWeek, nextWeek }: { week: DaySlot[]; date: string; today: string; prevWeek: string; nextWeek: string }) {
  const [picked, setPicked] = useState(date)
  const [last, setLast] = useState(date)
  if (date !== last) { setLast(date); setPicked(date) }
  const hi = useSlidingIndicator<HTMLDivElement>('.wd-cell.selected', [picked, week[0]?.date])

  return (
    <nav className="card week-strip" aria-label="Pick a day">
      <Link href={`/diet?date=${prevWeek}`} scroll={false} className="week-arrow" aria-label="Previous week">‹</Link>
      <div className="week-days" ref={hi.ref}>
        <span className={`wd-highlight${hi.ready ? ' ready' : ''}`} style={hi.style} aria-hidden="true" />
        {week.map((d) => {
          const wd = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'narrow' }).format(new Date(d.date + 'T00:00:00Z'))
          const inner = (
            <>
              <span className="wd">{wd}</span>
              <span className="wd-ring">
                <Ring value={d.kcal} target={d.targetKcal} size={34} stroke={3.5} />
                <span className="wd-num mono">{Number(d.date.slice(8))}</span>
              </span>
              <span className={`wd-dot${d.date === today ? ' today' : ''}`} />
            </>
          )
          return d.future
            ? <span key={d.date} className="wd-cell future" aria-hidden="true">{inner}</span>
            : <Link key={d.date} href={`/diet?date=${d.date}`} scroll={false} onClick={() => setPicked(d.date)}
                className={`wd-cell${d.date === picked ? ' selected' : ''}`}
                aria-label={`${d.date}: ${d.kcal} kcal`} aria-current={d.date === date ? 'date' : undefined}>{inner}</Link>
        })}
      </div>
      {nextWeek <= today
        ? <Link href={`/diet?date=${nextWeek}`} scroll={false} className="week-arrow" aria-label="Next week">›</Link>
        : <span className="week-arrow disabled" aria-hidden="true">›</span>}
    </nav>
  )
}
