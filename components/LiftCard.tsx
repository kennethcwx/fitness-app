'use client'

import { useState } from 'react'
import { NameSets } from '@/components/NameSets'
import { Collapse } from '@/components/Collapse'
import type { ExercisePick, RecentSession } from '@/lib/train'
import type { ExerciseOption } from '@/lib/muscles'

function dayLabel(iso: string): string {
  const tz = 'Asia/Singapore'
  const d = (x: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(x)
  const diff = Math.round((new Date(d(new Date())).getTime() - new Date(d(new Date(iso))).getTime()) / 86_400_000)
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso))
  return diff === 0 ? `Today · ${date}` : diff === 1 ? `Yesterday · ${date}` : date
}
const mins = (s: number) => `${Math.round(s / 60)} min`
const title = (g: string) => g[0].toUpperCase() + g.slice(1)

export function LiftCard({ s, open: initiallyOpen, yourExercises, allExercises }: {
  s: RecentSession; open: boolean; yourExercises: ExercisePick[]; allExercises: Pick<ExerciseOption, 'key' | 'name'>[]
}) {
  const [open, setOpen] = useState(initiallyOpen)
  const meta = [s.durationS ? mins(s.durationS) : null, s.kcal ? `${s.kcal} kcal` : null,
    s.volumeKg ? `${s.volumeKg.toLocaleString('en-US')} kg moved` : null].filter(Boolean).join(' · ')

  return (
    <article id={`lift-${s.id}`} className={`card lift-card${open ? ' open' : ''}`}>
      <button type="button" className="lift-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="lift-when">{dayLabel(s.start)}</span>
        <span className="lift-type">{s.type ?? 'Strength'}</span>
        <span className="lift-summary">
          <span className="mono">{s.totalSets}</span> sets{meta ? ` · ${meta}` : ''}
        </span>
        {!open && s.unnamedSets ? <span className="unnamed-badge">{s.unnamedSets} unnamed</span> : null}
        <span className="lift-chev" aria-hidden="true">{open ? '−' : '+'}</span>
      </button>

      <Collapse open={open}>
        <div className="lift-body">
          {s.muscles.length ? (
            <div className="muscle-tags">{s.muscles.map((m) => <span key={m}>{title(m)}</span>)}</div>
          ) : null}
          {s.exercises.length ? (
            <ul className="lift-list">
              {s.exercises.map((e, i) => (
                <li key={e.name + i}>
                  <span className="lift-name">{e.name}{e.labelled ? <span className="named-tag">named by you</span> : null}</span>
                  <span className="set-dots" aria-label={`${e.sets} sets`}>
                    {Array.from({ length: Math.min(e.sets, 8) }, (_, k) => <i key={k} />)}
                  </span>
                  <span className="lift-load">
                    <span className="mono">{e.reps}</span><span className="unit"> reps</span>
                    {e.weight ? <> · <span className="mono">{e.weight}</span><span className="unit"> kg</span></> : null}
                  </span>
                  {e.gain ? <span className="gain">+{e.gain} kg</span> : <span />}
                </li>
              ))}
            </ul>
          ) : null}
          {s.unnamed ? <NameSets activityId={s.id} unnamed={s.unnamed} yourExercises={yourExercises} allExercises={allExercises} /> : null}
        </div>
      </Collapse>
    </article>
  )
}
