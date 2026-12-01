'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { showToast } from '@/lib/toast'
import type { ExercisePick, Unnamed } from '@/lib/train'
import type { ExerciseOption } from '@/lib/muscles'

// Name Garmin's "Unknown" sets for one workout: confirm the guess, or pick an
// exercise and how many of the sets it covers.
export function NameSets({ activityId, unnamed, yourExercises, allExercises }: {
  activityId: string; unnamed: Unnamed; yourExercises: ExercisePick[]; allExercises: Pick<ExerciseOption, 'key' | 'name'>[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  // 'suggest' shows the guess or the split; 'pick' is choosing yourself.
  const [mode, setMode] = useState<'suggest' | 'pick'>(unnamed.guess || unnamed.split.length ? 'suggest' : 'pick')
  const [pick, setPick] = useState<string | null>(null)
  const [wanted, setWanted] = useState(unnamed.sets)
  const count = Math.max(1, Math.min(wanted, unnamed.sets)) // stays valid as sets get named
  const setCount = (f: (c: number) => number) => setWanted((w) => f(Math.max(1, Math.min(w, unnamed.sets))))
  const [busy, setBusy] = useState(false)

  async function save(key: string, sets: number) {
    setBusy(true)
    try {
      const res = await fetch('/api/lifts/labels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ activityId, key, sets }) })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      showToast(`Named ${sets} set${sets === 1 ? '' : 's'} as ${json.name}`, 'success')
      setPick(null)
      if (json.left === 0) setOpen(false)
      else { setWanted(json.left); setMode('pick') } // carry on naming the rest
      router.refresh()
    } catch (e) {
      showToast(e instanceof Error && e.message ? e.message : 'Couldn’t save. Try again.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function remove(key: string, name: string) {
    setBusy(true)
    const res = await fetch(`/api/lifts/labels?activityId=${encodeURIComponent(activityId)}&key=${key}`, { method: 'DELETE' })
    setBusy(false)
    if (res.ok) { showToast(`Removed ${name}`, 'success'); router.refresh() } else showToast('Couldn’t remove. Try again.', 'error')
  }

  const detail = [unnamed.repsPerSet ? `~${unnamed.repsPerSet} reps` : null, unnamed.maxWeight ? `≤${unnamed.maxWeight} kg` : null].filter(Boolean).join(' · ')

  async function useSplit() {
    setBusy(true)
    try {
      for (const p of unnamed.split) {
        const res = await fetch('/api/lifts/labels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ activityId, key: p.key, sets: p.sets }) })
        if (!res.ok) throw new Error((await res.json()).error)
      }
      showToast(`Named ${unnamed.sets} sets across ${unnamed.split.length} exercises`, 'success')
      setOpen(false)
      router.refresh()
    } catch (e) {
      showToast(e instanceof Error && e.message ? e.message : 'Couldn’t save. Try again.', 'error')
      router.refresh()
    } finally {
      setBusy(false)
    }
  }
  const yours = new Set(yourExercises.map((e) => e.key))

  return (
    <div className="name-sets">
      {unnamed.labels.length ? (
        <div className="chip-row">
          {unnamed.labels.map((l) => (
            <span key={l.key} className="label-chip">
              {l.name} <span className="mono">×{l.sets}</span>
              <button type="button" aria-label={`Remove ${l.name}`} onClick={() => remove(l.key, l.name)} disabled={busy}>×</button>
            </span>
          ))}
        </div>
      ) : null}

      {unnamed.sets > 0 ? (
        !open ? (
          <button type="button" className="name-sets-open" onClick={() => setOpen(true)}>
            <span><span className="mono">{unnamed.sets}</span> unnamed{detail ? <span className="muted-inline"> · {detail}</span> : null}</span>
            <span className="text-link">Name them</span>
          </button>
        ) : (
          <div className="name-sets-panel">
            {mode === 'suggest' && unnamed.guess ? (
              <div className="guess">
                <p>Probably <strong>{unnamed.guess.name}</strong>: {unnamed.guess.why}.</p>
                <div className="chip-row">
                  <button type="button" className="chip active" disabled={busy} onClick={() => save(unnamed.guess!.key, unnamed.sets)}>
                    Yes, all {unnamed.sets}
                  </button>
                  <button type="button" className="chip" disabled={busy} onClick={() => setMode('pick')}>Something else</button>
                </div>
              </div>
            ) : mode === 'suggest' && unnamed.split.length ? (
              <div className="guess">
                <p>Split across your usual exercises?</p>
                <div className="split-list">
                  {unnamed.split.map((p) => <span key={p.key}><span className="mono">{p.sets}</span> {p.name}</span>)}
                </div>
                <div className="chip-row">
                  <button type="button" className="chip active" disabled={busy} onClick={useSplit}>{busy ? 'Saving…' : 'Use this'}</button>
                  <button type="button" className="chip" disabled={busy} onClick={() => setMode('pick')}>Pick myself</button>
                </div>
              </div>
            ) : (
              <>
                <div className="label">Which exercise? <span className="muted-inline">{unnamed.sets} unnamed left</span></div>
                {yourExercises.length ? (
                  <div className="chip-row">
                    {yourExercises.map((e) => (
                      <button key={e.key} type="button" className={`chip${pick === e.key ? ' active' : ''}`} onClick={() => setPick(e.key)}>{e.name}</button>
                    ))}
                  </div>
                ) : null}
                <select className="name-sets-select" value={pick && !yours.has(pick) ? pick : ''} onChange={(e) => { if (e.target.value) setPick(e.target.value) }} aria-label="All exercises">
                  <option value="">{yourExercises.length ? 'Other exercise…' : 'Pick an exercise…'}</option>
                  {allExercises.filter((e) => !yours.has(e.key)).map((e) => <option key={e.key} value={e.key}>{e.name}</option>)}
                </select>
                {unnamed.sets > 1 ? (
                  <div className="stepper-row">
                    <span>Sets of this exercise</span>
                    <div className="stepper">
                      <button type="button" aria-label="Fewer sets" onClick={() => setCount((c) => Math.max(1, c - 1))} disabled={count <= 1}>−</button>
                      <span className="mono">{count} of {unnamed.sets}</span>
                      <button type="button" aria-label="More sets" onClick={() => setCount((c) => Math.min(unnamed.sets, c + 1))} disabled={count >= unnamed.sets}>+</button>
                    </div>
                  </div>
                ) : null}
                <div className="chip-row">
                  <button type="button" className="chip active" disabled={!pick || busy} onClick={() => pick && save(pick, count)}>
                    {busy ? 'Saving…' : !pick ? 'Pick an exercise' : count === unnamed.sets ? `Name all ${count}` : `Name ${count} of ${unnamed.sets}`}
                  </button>
                  <button type="button" className="chip" onClick={() => { setOpen(false); setPick(null); setMode(unnamed.guess || unnamed.split.length ? 'suggest' : 'pick') }}>Cancel</button>
                </div>
              </>
            )}
          </div>
        )
      ) : null}
    </div>
  )
}
