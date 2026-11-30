'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { DeleteMeal } from '@/components/DeleteMeal'
import { showToast } from '@/lib/toast'
import type { MealView } from '@/lib/diet'
import { foodIcon } from '@/lib/food-icon'

function time(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Singapore', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

export function MealRow({ meal, isToday }: { meal: MealView; isToday: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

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
      router.push('/diet')
    } catch {
      showToast(`${meal.title} wasn’t logged. Try again.`, 'error')
      setBusy(false)
    }
  }

  return (
    <li className={`meal ${open ? 'open' : ''}`}>
      <button type="button" className="meal-main" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {meal.photoUrl
          ? <img src={meal.photoUrl} alt="" className="meal-thumb" />
          : <span className={`meal-thumb icon-tile ${kind}`} aria-hidden="true"><Icon size={24} strokeWidth={1.75} /></span>}
        <span className="meal-text">
          <span className="meal-title">{meal.title}</span>
          <span className="meal-meta">{time(meal.eatenAt)}{itemLine ? ` · ${itemLine}` : ''}</span>
          {total > 0 ? (
            <span className="macro-split" aria-hidden="true">
              <i className="p" style={{ flexGrow: pk }} /><i className="c" style={{ flexGrow: ck }} /><i className="f" style={{ flexGrow: fk }} />
            </span>
          ) : null}
        </span>
        <span className="meal-nums">
          <span className="meal-kcal"><span className="mono">{Math.round(meal.kcal).toLocaleString('en-US')}</span><span className="unit"> kcal</span></span>
          <span className="meal-p"><span className="mono">{Math.round(meal.protein)}</span> g protein</span>
        </span>
      </button>

      {open ? (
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
            {!isToday
              ? <button type="button" className="chip" onClick={logAgain} disabled={busy}>{busy ? 'Logging…' : 'Log again today'}</button>
              : <span className="sub" style={{ margin: 0 }}>{meal.confidence ? `AI estimate · ${meal.confidence} confidence` : 'Logged by you'}</span>}
            <DeleteMeal id={meal.id} name={meal.title} />
          </div>
        </div>
      ) : null}
    </li>
  )
}
