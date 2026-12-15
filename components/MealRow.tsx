'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Collapse } from '@/components/Collapse'
import { showToast } from '@/lib/toast'
import { scheduleDelete } from '@/lib/pending-delete'
import type { MealView } from '@/lib/diet'
import { foodIcon } from '@/lib/food-icon'

function time(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Singapore', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

export function MealRow({ meal, isToday, highlight = false }: { meal: MealView; isToday: boolean; highlight?: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(meal.status === 'failed')
  const [busy, setBusy] = useState(false)
  const estimating = meal.status === 'estimating'
  const failed = meal.status === 'failed'
  // Numbers that just arrived from the background estimate fade in; nothing else moves.
  const wasEstimating = useRef(estimating)
  const landed = wasEstimating.current && !estimating
  useEffect(() => { wasEstimating.current = estimating }, [estimating])
  const [editing, setEditing] = useState(failed)
  const [removed, setRemoved] = useState(false)
  useEffect(() => {
    if (highlight) document.getElementById(`meal-${meal.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [highlight, meal.id])

  function remove() {
    setRemoved(true)
    setOpen(false)
    const cancel = scheduleDelete(meal.id, async () => {
      const res = await fetch(`/api/meals?id=${meal.id}`, { method: 'DELETE', keepalive: true }).catch(() => null)
      if (!res?.ok) showToast(`${meal.title} wasn’t deleted. Try again.`, 'error')
      router.refresh()
    })
    showToast(`Deleted ${meal.title}`, 'success', undefined, { label: 'Undo', onClick: () => { cancel(); setRemoved(false) } })
  }
  const localTime = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(meal.eatenAt)).replace(', ', 'T')
  const [form, setForm] = useState({ title: failed && meal.title === 'Meal' ? '' : meal.title, when: localTime, ...(failed ? { kcal: '', protein_g: '', carbs_g: '', fat_g: '' } : { kcal: String(Math.round(meal.kcal)), protein_g: String(Math.round(meal.protein)), carbs_g: String(Math.round(meal.carbs)), fat_g: String(Math.round(meal.fat)) }) })

  async function saveEdit() {
    setBusy(true)
    try {
      const res = await fetch('/api/meals', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: meal.id, title: form.title, eatenAt: new Date(`${form.when}:00+08:00`).toISOString(),
          kcal: form.kcal, protein_g: form.protein_g, carbs_g: form.carbs_g, fat_g: form.fat_g }),
      })
      if (!res.ok) throw new Error()
      showToast(`Updated ${form.title || 'meal'}`, 'success')
      setEditing(false)
      router.refresh()
    } catch {
      showToast('Changes weren’t saved. Try again.', 'error')
    } finally {
      setBusy(false)
    }
  }

  // Split of energy by macro, for the thin bar under each meal.
  const pk = meal.protein * 4, ck = meal.carbs * 4, fk = meal.fat * 9
  const total = pk + ck + fk
  const { Icon, kind } = foodIcon(meal.title, meal.items.map((i) => i.name))
  const itemLine = meal.items.length > 1 ? meal.items.map((i) => i.name).join(', ') : null

  async function logAgain() {
    setBusy(true)
    try {
      const res = await fetch('/api/meals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ copyMealId: meal.id }) })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      const left = json.day?.kcalLeft
      showToast(`Logged ${meal.title} for today${left != null ? ` · ${Math.max(0, left).toLocaleString('en-US')} kcal left` : ''}`, 'success')
      router.push(`/diet?new=${json.id ?? ''}`)
    } catch {
      showToast(`${meal.title} wasn’t logged. Try again.`, 'error')
      setBusy(false)
    }
  }

  return (
    <li className={`meal${open ? ' open' : ''}${removed ? ' removed' : ''}${highlight ? ' meal-new' : ''}${estimating ? ' estimating-meal' : ''}${failed ? ' failed-meal' : ''}`} id={`meal-${meal.id}`}>
      <Collapse open={!removed}>
      <button type="button" className="meal-main" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {meal.photoUrl
          ? <img src={meal.photoUrl} alt="" className="meal-thumb" />
          : <span className={`meal-thumb icon-tile ${kind}`} aria-hidden="true"><Icon size={24} strokeWidth={1.75} /></span>}
        <span className="meal-text">
          <span className="meal-title">{estimating ? (meal.title === 'Meal' ? 'Working out the numbers…' : meal.title) : meal.title}</span>
          <span className="meal-meta">{time(meal.eatenAt)}{estimating ? ' · Estimating' : failed ? ' · Couldn’t estimate' : itemLine ? ` · ${itemLine}` : ''}</span>
          {total > 0 ? (
            <span className="macro-split" aria-hidden="true">
              <i className="p" style={{ flexGrow: pk }} /><i className="c" style={{ flexGrow: ck }} /><i className="f" style={{ flexGrow: fk }} />
            </span>
          ) : null}
        </span>
        {estimating ? (
          <span className="meal-nums" aria-label="Estimating">
            <span className="skeleton meal-num-skel" />
            <span className="skeleton meal-num-skel small" />
          </span>
        ) : (
        <span className={`meal-nums${landed ? ' landed' : ''}`}>
          <span className="meal-kcal"><span className="mono">{failed ? '–' : Math.round(meal.kcal).toLocaleString('en-US')}</span><span className="unit"> kcal</span></span>
          <span className="meal-p">{failed ? 'Add numbers' : <><span className="mono">{Math.round(meal.protein)}</span> g protein</>}</span>
        </span>
        )}
      </button>

      <Collapse open={open}>
      {editing ? (
        <div className="meal-detail meal-edit">
          <label className="field"><span className="field-label small">Name</span>
            <input value={form.title} placeholder="What did you eat?" onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <label className="field"><span className="field-label small">Time</span>
            <input type="datetime-local" value={form.when} onChange={(e) => setForm({ ...form, when: e.target.value })} /></label>
          <div className="item-macros">
            {([['kcal', 'kcal'], ['protein_g', 'Protein g'], ['carbs_g', 'Carbs g'], ['fat_g', 'Fat g']] as const).map(([k, l]) => (
              <label key={k} className="macro-field"><span className="field-label small">{l}</span>
                <input inputMode="decimal" value={form[k]} placeholder="0" onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>
            ))}
          </div>
          {meal.items.length > 1 ? <p className="sub" style={{ margin: 0 }}>Changing the totals replaces the item breakdown with one line.</p> : null}
          <div className="chip-row">
            <button type="button" className="chip active" onClick={saveEdit} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
            <button type="button" className="chip" onClick={() => setEditing(false)} disabled={busy}>Cancel</button>
          </div>
        </div>
      ) : null}
      {!editing ? (
        <div className="meal-detail">
          <dl className="meal-macros">
            <div><dt>Protein</dt><dd className="mono">{Math.round(meal.protein)} g</dd></div>
            <div><dt>Carbs</dt><dd className="mono">{Math.round(meal.carbs)} g</dd></div>
            <div><dt>Fat</dt><dd className="mono">{Math.round(meal.fat)} g</dd></div>
          </dl>
          {meal.items.length > 1 ? (
            <ul className="meal-items">
              {meal.items.map((i, n) => (
                <li key={n}><span>{i.name}</span><span className="mono">{Math.round(i.kcal)} kcal</span></li>
              ))}
            </ul>
          ) : null}
          <div className="card-actions">
            <button type="button" className="chip" onClick={() => setEditing(true)}>Edit</button>
            {!isToday
              ? <button type="button" className="chip" onClick={logAgain} disabled={busy}>{busy ? 'Logging…' : 'Log again today'}</button>
              : <span className="sub meal-source">{meal.confidence ? `AI estimate · ${meal.confidence}` : 'Logged by you'}</span>}
            <button type="button" className="chip danger" onClick={remove}>Delete</button>
          </div>
        </div>
      ) : null}
      </Collapse>
      </Collapse>
    </li>
  )
}
