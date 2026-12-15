'use client'

import { useEffect, useState } from 'react'
import { BodyFigure } from '@/components/BodyFigure'
import { Collapse } from '@/components/Collapse'
import type { MuscleGroup } from '@/lib/muscles'
import type { MuscleStatus } from '@/lib/train'

const STATUS_LABEL = { fresh: 'Fresh', recovering: 'Recovering', recent: 'Needs rest' } as const
const PLAYED_KEY = 'bodymap-played'
const LAST_KEY = 'bodymap-last'

function ago(hours: number | null): string {
  if (hours == null) return 'not in 3 weeks'
  if (hours < 24) return 'today'
  const d = Math.floor(hours / 24)
  if (d > 7) return `on ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(Date.now() - hours * 3600e3))}`
  return d === 1 ? 'yesterday' : `${d} days ago`
}

const ORDER = { fresh: 0, recovering: 1, recent: 2 } as const
const title = (g: string) => g[0].toUpperCase() + g.slice(1)

export function BodyMap({ statuses }: { statuses: MuscleStatus[] }) {
  const [selected, setSelected] = useState<MuscleGroup | null>(null)
  const [animate, setAnimate] = useState(false)
  const [changed, setChanged] = useState<Set<MuscleGroup>>(new Set())

  useEffect(() => {
    try {
      // Fill-in plays once per browser session; a muscle whose status changed since the last visit pulses once.
      if (!sessionStorage.getItem(PLAYED_KEY)) { setAnimate(true); sessionStorage.setItem(PLAYED_KEY, '1') }
      const now = Object.fromEntries(statuses.map((s) => [s.group, s.status]))
      const prev = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null') as Record<string, string> | null
      if (prev) setChanged(new Set(statuses.filter((s) => prev[s.group] && prev[s.group] !== s.status).map((s) => s.group)))
      localStorage.setItem(LAST_KEY, JSON.stringify(now))
    } catch { /* storage unavailable: no animation */ }
  }, [statuses])

  const byGroup = new Map(statuses.map((s) => [s.group, s]))
  const pick = (g: MuscleGroup) => setSelected((cur) => (cur === g ? null : g))
  const [shown, setShown] = useState<MuscleGroup | null>(null)
  if (selected && selected !== shown) setShown(selected)
  const sel = shown ? byGroup.get(shown) : null

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="body-map">
        <BodyFigure
          label={`Muscle freshness. ${statuses.map((s) => `${s.group} ${STATUS_LABEL[s.status].toLowerCase()}`).join(', ')}.`}
          classFor={(g) => `m-${byGroup.get(g)?.status ?? 'fresh'}${changed.has(g) ? ' m-pulse' : ''}`}
          onSelect={pick}
          selected={selected}
          animate={animate}
          captions
          height={250}
        />
      </div>
      <div className="legend" aria-hidden="true">
        <span><i className="dot fresh" />Fresh</span>
        <span><i className="dot recovering" />Recovering</span>
        <span><i className="dot recent" />Trained in last 48 h</span>
      </div>

      <Collapse open={!!selected}>
      {sel ? (
        <div className="muscle-detail" aria-live="polite">
          <div className="bar-head">
            <span className="muscle-detail-name">{sel.group}</span>
            <span className={`status-pill ${sel.status}`}>{STATUS_LABEL[sel.status]}</span>
          </div>
          <div className="muscle-detail-stats">
            <div><span className="label">Last trained</span><strong>{title(ago(sel.hoursSince))}</strong></div>
            <div><span className="label">Sets in 7 days</span><strong className="mono">{sel.sets7d}</strong></div>
          </div>
          {sel.exercises.length ? <p className="sub" style={{ marginTop: 0 }}>{sel.exercises.join(', ')}</p> : null}
        </div>
      ) : null}
      </Collapse>

      <ul className="muscle-list">
        {[...statuses].sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.sets7d - a.sets7d).map((m) => (
          <li key={m.group}>
            <button type="button" aria-pressed={selected === m.group} onClick={() => pick(m.group)}>
              <i className={`dot ${m.status}`} />
              <span className="muscle-list-name">{title(m.group)}</span>
              <span className="mono muscle-list-sets">{m.sets7d}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="sub" style={{ margin: 0 }}>Numbers are sets in the last 7 days.</p>
    </div>
  )
}
