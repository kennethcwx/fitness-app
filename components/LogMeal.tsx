'use client'

import { useRef, useState } from 'react'
import type { MealEstimate, MealItem } from '@/lib/food-ai'

type SavedMeal = { id: string; name: string; kcal: number; protein_g: number }
type Step = 'input' | 'estimating' | 'review' | 'saving'

// Shrinks the photo before upload: faster on mobile data, cheaper for the AI.
async function resize(file: File, max = 1024): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = reject
      i.src = url
    })
    const scale = Math.min(1, max / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b ?? file), 'image/jpeg', 0.75))
  } finally {
    URL.revokeObjectURL(url)
  }
}

function nowLocalInput(): string {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

const MACROS: { key: keyof MealItem; label: string }[] = [
  { key: 'kcal', label: 'kcal' }, { key: 'protein_g', label: 'P' }, { key: 'carbs_g', label: 'C' }, { key: 'fat_g', label: 'F' },
]

export function LogMeal({ savedMeals }: { savedMeals: SavedMeal[] }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<Step>('input')
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [elapsed, setElapsed] = useState(0)

  const [title, setTitle] = useState('')
  const [items, setItems] = useState<MealItem[]>([])
  const [meta, setMeta] = useState<{ provider: string; raw: string; photoPath: string | null; confidence: string; notes: string | null } | null>(null)
  const [eatenAt, setEatenAt] = useState(nowLocalInput())
  const [saveFrequent, setSaveFrequent] = useState(false)

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const small = await resize(file)
    setPhoto(small)
    setPreview(URL.createObjectURL(small))
  }

  async function estimate() {
    setError(null)
    if (!photo && !text.trim()) { setError('Add a photo or describe what you ate.'); return }
    setStep('estimating')
    setElapsed(0)
    const started = Date.now()
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000)
    const form = new FormData()
    if (photo) form.append('photo', photo, 'meal.jpg')
    form.append('text', text)
    const res = await fetch('/api/meals/estimate', { method: 'POST', body: form }).finally(() => clearInterval(timer))
    const body = await res.json().catch(() => ({ error: 'Something went wrong.' }))
    if (!res.ok) { setError(body.error); setStep('input'); return }
    const est = body.estimate as MealEstimate
    setTitle(est.title)
    setItems(est.items)
    setMeta({ provider: body.provider, raw: body.raw, photoPath: body.photoPath, confidence: est.confidence, notes: est.notes })
    setStep('review')
  }

  function update(i: number, key: keyof MealItem, value: string) {
    setItems((prev) => prev.map((item, idx) =>
      idx !== i ? item : { ...item, [key]: key === 'name' ? value : value === '' ? 0 : Number(value) }))
  }

  function scaleAll(factor: number) {
    setItems((prev) => prev.map((i) => ({
      ...i,
      grams: i.grams == null ? null : Math.round(i.grams * factor),
      kcal: Math.round(i.kcal * factor),
      protein_g: Math.round(i.protein_g * factor * 10) / 10,
      carbs_g: Math.round(i.carbs_g * factor * 10) / 10,
      fat_g: Math.round(i.fat_g * factor * 10) / 10,
    })))
  }

  async function save() {
    setError(null)
    setStep('saving')
    const res = await fetch('/api/meals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title, description: text, eatenAt: new Date(eatenAt).toISOString(), items,
        photoPath: meta?.photoPath, provider: meta?.provider, confidence: meta?.confidence, aiRaw: meta?.raw,
        saveAsFrequent: saveFrequent,
      }),
    })
    if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? 'Could not save.'); setStep('review'); return }
    window.location.href = '/diet'
  }

  async function logSaved(id: string) {
    setError(null)
    setStep('saving')
    const res = await fetch('/api/meals', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ savedMealId: id, eatenAt: new Date().toISOString() }),
    })
    if (!res.ok) { setError('Could not log that meal.'); setStep('input'); return }
    window.location.href = '/diet'
  }

  const total = (k: keyof MealItem) => items.reduce((a, i) => a + Number(i[k] || 0), 0)

  if (step === 'review' || step === 'saving') {
    return (
      <div className="stack">
        {preview ? <img src={preview} alt="Your meal" className="meal-photo" /> : null}
        <label className="field">
          <span className="label">Meal</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        {meta ? (
          <p className="muted" style={{ fontSize: 12 }}>
            Confidence: {meta.confidence}{meta.notes ? `. ${meta.notes}` : ''}
          </p>
        ) : null}

        <div className="card stack">
          <div className="bar-head"><span className="label">Items</span><span className="label">Edit any number</span></div>
          {items.map((item, i) => (
            <div key={i} className="item-row">
              <div className="item-top">
                <input className="item-name" value={item.name} onChange={(e) => update(i, 'name', e.target.value)} aria-label="Item name" />
                <input className="item-num" inputMode="numeric" value={item.grams ?? ''} placeholder="g"
                  onChange={(e) => update(i, 'grams', e.target.value)} aria-label="Grams" />
                <span className="mono muted" style={{ fontSize: 11 }}>g</span>
                <button type="button" className="icon-btn" aria-label={`Remove ${item.name}`}
                  onClick={() => setItems((p) => p.filter((_, idx) => idx !== i))}>×</button>
              </div>
              <div className="item-macros">
                {MACROS.map((m) => (
                  <label key={m.key} className="macro-field">
                    <span className="label">{m.label}</span>
                    <input inputMode="decimal" value={String(item[m.key] ?? '')} onChange={(e) => update(i, m.key, e.target.value)} />
                  </label>
                ))}
              </div>
            </div>
          ))}
          <button type="button" className="btn" onClick={() => setItems((p) => [...p, { name: '', grams: null, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }])}>
            Add item
          </button>
        </div>

        <div className="card">
          <div className="bar-head" style={{ marginBottom: 10 }}><span className="label">Portion</span></div>
          <div className="chip-row">
            {[0.5, 0.75, 1.25, 1.5].map((f) => (
              <button key={f} type="button" className="chip" onClick={() => scaleAll(f)}>×{f}</button>
            ))}
          </div>
        </div>

        <div className="card totals">
          <div><div className="label">kcal</div><div className="big">{Math.round(total('kcal'))}</div></div>
          <div><div className="label">Protein</div><div className="big">{Math.round(total('protein_g'))}g</div></div>
          <div><div className="label">Carbs</div><div className="big">{Math.round(total('carbs_g'))}g</div></div>
          <div><div className="label">Fat</div><div className="big">{Math.round(total('fat_g'))}g</div></div>
        </div>

        <label className="field">
          <span className="label">Eaten at</span>
          <input type="datetime-local" value={eatenAt} onChange={(e) => setEatenAt(e.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={saveFrequent} onChange={(e) => setSaveFrequent(e.target.checked)} />
          <span>Save as a frequent meal</span>
        </label>
        {error ? <p className="error" role="alert">{error}</p> : null}
        <button className="btn btn-primary" onClick={save} disabled={step === 'saving'}>
          {step === 'saving' ? 'Saving…' : 'Save meal'}
        </button>
        <button className="btn" onClick={() => setStep('input')} disabled={step === 'saving'}>Back</button>
      </div>
    )
  }

  return (
    <div className="stack">
      <input ref={fileInput} type="file" accept="image/*" capture="environment" hidden onChange={onPhoto} />
      {preview ? (
        <button type="button" className="photo-btn has-photo" onClick={() => fileInput.current?.click()} aria-label="Retake photo">
          <img src={preview} alt="Your meal" className="meal-photo" />
        </button>
      ) : (
        <button type="button" className="photo-btn" onClick={() => fileInput.current?.click()}>
          <svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
          <span>Take or choose a photo</span>
        </button>
      )}
      <label className="field">
        <span className="label">What did you eat? (optional with a photo)</span>
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)}
          placeholder="e.g. chicken rice, extra chicken, half rice, iced kopi-o kosong" />
      </label>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button className="btn btn-primary" onClick={estimate} disabled={step === 'estimating'}>
        {step === 'estimating' ? `Estimating… ${elapsed}s` : 'Estimate'}
      </button>

      {savedMeals.length ? (
        <section className="stack" aria-label="Frequent meals" style={{ marginTop: 8 }}>
          <div className="label">Frequent meals · tap to log now</div>
          {savedMeals.map((m) => (
            <button key={m.id} type="button" className="card saved-meal" onClick={() => logSaved(m.id)}>
              <span>{m.name}</span>
              <span className="mono muted" style={{ fontSize: 12 }}>{Math.round(m.kcal)} kcal · {Math.round(m.protein_g)}g P</span>
            </button>
          ))}
        </section>
      ) : null}
    </div>
  )
}
