'use client'

import { useSlidingIndicator } from '@/components/SlidingIndicator'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { MealEstimate, MealItem } from '@/lib/food-ai'
import { flashToast } from '@/lib/toast'

type SavedMeal = { id: string; name: string; kcal: number; protein_g: number }
type RecentMeal = SavedMeal & { when: string }
type Step = 'input' | 'estimating' | 'review' | 'saving'
type DaySummary = { isToday: boolean; kcalLeft: number | null; proteinLeft: number | null }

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

// Meal slots, matching how Diet groups meals (lib/diet mealSlot).
const SLOTS = [
  { key: 'Breakfast', time: '08:30', until: 10.5 },
  { key: 'Lunch', time: '12:30', until: 15 },
  { key: 'Snacks', time: '16:00', until: 17.5 },
  { key: 'Dinner', time: '19:30', until: 24 },
] as const
type Slot = (typeof SLOTS)[number]['key']

function slotOf(local: string): Slot {
  const [h, m] = local.slice(11, 16).split(':').map(Number)
  const t = h + m / 60
  return SLOTS.find((s) => t < s.until)!.key
}

// The time to save for a slot: now, if it's today and you're in that slot;
// otherwise the slot's usual time on that day.
function timeForSlot(slot: Slot, date?: string): string {
  const now = nowLocalInput()
  const day = date ?? now.slice(0, 10)
  if (day === now.slice(0, 10) && slotOf(now) === slot) return now
  return `${day}T${SLOTS.find((s) => s.key === slot)!.time}`
}

function SlotChips({ value, onChange, disabled }: { value: Slot; onChange: (s: Slot) => void; disabled?: boolean }) {
  // Same gliding highlight as the tab bar and Trends switch.
  const thumb = useSlidingIndicator<HTMLDivElement>('.chip.active', [value])
  return (
    <div className={`slot-chips${thumb.ready ? ' live' : ''}`} role="radiogroup" aria-label="Which meal" ref={thumb.ref}>
      <span className={`slot-thumb${thumb.ready ? ' ready' : ''}`} style={thumb.style} aria-hidden="true" />
      {SLOTS.map((s) => (
        <button key={s.key} type="button" role="radio" aria-checked={value === s.key} disabled={disabled}
          className={`chip${value === s.key ? ' active' : ''}`} onClick={() => onChange(s.key)}>
          {s.key === 'Snacks' ? 'Snack' : s.key}
        </button>
      ))}
    </div>
  )
}

// One line for the toast after saving: what's left for the day.
export function remainingLine(day: DaySummary | undefined): string | undefined {
  if (!day || !day.isToday) return undefined
  const parts: string[] = []
  if (day.proteinLeft != null) parts.push(day.proteinLeft > 0 ? `${day.proteinLeft} g protein left` : 'Protein target reached')
  if (day.kcalLeft != null) parts.push(day.kcalLeft >= 0 ? `${day.kcalLeft} kcal left` : `${-day.kcalLeft} kcal over`)
  return parts.length ? parts.join(', ') + ' today.' : undefined
}

const MACROS: { key: keyof MealItem; label: string }[] = [
  { key: 'kcal', label: 'kcal' }, { key: 'protein_g', label: 'Protein' }, { key: 'carbs_g', label: 'Carbs' }, { key: 'fat_g', label: 'Fat' },
]

function stageText(seconds: number, hasPhoto: boolean): string {
  if (seconds < 2) return hasPhoto ? 'Sending photo' : 'Sending description'
  if (seconds < 8) return hasPhoto ? 'Reading your plate' : 'Working out portions'
  if (seconds < 15) return 'Still working. Plates with several items take longer'
  return 'The AI is busy, so trying a backup model'
}

export function LogMeal({ savedMeals, recentMeals = [], date }: { savedMeals: SavedMeal[]; recentMeals?: RecentMeal[]; date?: string }) {
  const router = useRouter()
  const fileInput = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)
  const [step, setStep] = useState<Step>('input')
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [loggingId, setLoggingId] = useState<string | null>(null)
  const [loggedId, setLoggedId] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [items, setItems] = useState<MealItem[]>([])
  const [meta, setMeta] = useState<{ provider: string; raw: string; photoPath: string | null; confidence: string; notes: string | null } | null>(null)
  const [eatenAt, setEatenAt] = useState(() => timeForSlot(slotOf(nowLocalInput()), date))
  const [showTime, setShowTime] = useState(false)
  const slot = slotOf(eatenAt)
  const pickSlot = (s: Slot) => setEatenAt(timeForSlot(s, date))
  const [saveFrequent, setSaveFrequent] = useState(false)
  const [canManual, setCanManual] = useState(false)
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null)

  // Skip the AI: one line to fill in, named from what you typed. Keeps a photo
  // already uploaded by a failed estimate.
  function enterManually() {
    const name = text.trim() ? text.trim().replace(/^\w/, (c) => c.toUpperCase()) : 'Meal'
    setError(null)
    setTitle(name)
    setItems([{ name, grams: null, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }])
    setMeta({ provider: 'manual', raw: '', photoPath: failedPhoto, confidence: '', notes: null })
    setStep('review')
  }

  // Warm up the Diet screen so the jump after saving is instant.
  useEffect(() => { router.prefetch('/diet') }, [router])

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    setPreparing(true)
    try {
      const small = await resize(file)
      setPhoto(small)
      setPreview(URL.createObjectURL(small))
    } catch {
      setError('That photo couldn’t be opened. Try taking it again, or describe the meal instead.')
    } finally {
      setPreparing(false)
    }
  }

  // Snap and go: save now, let the AI fill in the numbers in the background.
  const [quickSaving, setQuickSaving] = useState(false)
  async function quickLog() {
    setError(null)
    if (!photo && !text.trim()) { setError('Add a photo or describe what you ate.'); return }
    setQuickSaving(true)
    const form = new FormData()
    if (photo) form.append('photo', photo, 'meal.jpg')
    form.append('text', text)
    form.append('eatenAt', new Date(eatenAt).toISOString())
    try {
      const res = await fetch('/api/meals/quick', { method: 'POST', body: form })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setError(body.error ?? 'The meal wasn’t saved. Try again.'); setQuickSaving(false); return }
      flashToast(`${slot === 'Snacks' ? 'Snack' : slot} logged`, 'success', 'Working out the numbers. They’ll appear in a few seconds.')
      router.push(`/diet?${date ? `date=${date}&` : ''}new=${body.id}`)
      router.refresh()
    } catch {
      setError('No connection to the app. Check your signal and try again.')
      setQuickSaving(false)
    }
  }

  async function estimate() {
    setError(null)
    if (!photo && !text.trim()) { setError('Add a photo or describe what you ate.'); return }
    setStep('estimating')
    setElapsed(0)
    const started = Date.now()
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500)
    abort.current = new AbortController()
    const form = new FormData()
    if (photo) form.append('photo', photo, 'meal.jpg')
    form.append('text', text)
    try {
      const res = await fetch('/api/meals/estimate', { method: 'POST', body: form, signal: abort.current.signal })
      const body = await res.json().catch(() => ({ error: 'The estimate didn’t come back. Check your connection and try again.' }))
      if (!res.ok) { setError(body.error); setFailedPhoto(body.photoPath ?? null); setCanManual(true); setStep('input'); return }
      const est = body.estimate as MealEstimate
      setTitle(est.title)
      setItems(est.items)
      setMeta({ provider: body.provider, raw: body.raw, photoPath: body.photoPath, confidence: est.confidence, notes: est.notes })
      setStep('review')
    } catch (err) {
      setStep('input')
      if ((err as Error).name !== 'AbortError') setError('No connection to the app. Check your signal and try again.')
    } finally {
      clearInterval(timer)
    }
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
    try {
      const res = await fetch('/api/meals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title, description: text, eatenAt: new Date(eatenAt).toISOString(), items,
          photoPath: meta?.photoPath, provider: meta?.provider, confidence: meta?.confidence, aiRaw: meta?.raw,
          saveAsFrequent: saveFrequent,
        }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setError(body.error ?? 'The meal wasn’t saved. Try again.'); setStep('review'); return }
      flashToast(`Saved ${body.name}: ${body.kcal} kcal, ${body.protein} g protein`, 'success', remainingLine(body.day))
      router.push(`/diet?${date ? `date=${date}&` : ''}new=${body.id ?? ''}`)
      router.refresh()
    } catch {
      setError('No connection to the app. Your meal is still here, so try Save again.')
      setStep('review')
    }
  }

  async function logSaved(m: SavedMeal, copy = false) {
    setError(null)
    setLoggingId(m.id)
    try {
      const res = await fetch('/api/meals', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [copy ? 'copyMealId' : 'savedMealId']: m.id, eatenAt: new Date(eatenAt).toISOString() }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setError(`${m.name} wasn’t logged. Try again.`); return }
      flashToast(`Logged ${m.name}: ${body.kcal} kcal, ${body.protein} g protein`, 'success', remainingLine(body.day))
      // Show the card confirm itself before moving on to Diet.
      setLoggedId(m.id)
      await new Promise((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450))
      router.push(`/diet?${date ? `date=${date}&` : ''}new=${body.id ?? ''}`)
      router.refresh()
    } catch {
      setError('No connection to the app. Try again.')
    } finally {
      setLoggingId(null)
    }
  }

  const total = (k: keyof MealItem) => items.reduce((a, i) => a + Number(i[k] || 0), 0)

  if (step === 'review' || step === 'saving') {
    const low = meta?.confidence === 'low'
    return (
      <div className="stack">
        {preview ? <img src={preview} alt="Your meal" className="meal-photo" /> : null}

        <div className="totals-sticky card totals" aria-live="polite">
          <div><div className="label">kcal</div><div className="big">{Math.round(total('kcal'))}</div></div>
          <div><div className="label">Protein</div><div className="big">{Math.round(total('protein_g'))}g</div></div>
          <div><div className="label">Carbs</div><div className="big">{Math.round(total('carbs_g'))}g</div></div>
          <div><div className="label">Fat</div><div className="big">{Math.round(total('fat_g'))}g</div></div>
        </div>

        <label className="field">
          <span className="field-label">Meal name</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>

        {meta?.provider === 'manual' ? (
          <div className="notice">
            <span>Type the calories and protein. Carbs and fat are optional, and you can split it into items with Add item.</span>
          </div>
        ) : meta ? (
          <div className={`notice ${low ? 'warn' : ''}`}>
            <span className={`confidence ${meta.confidence}`}>{meta.confidence} confidence</span>
            <span>{low ? 'Check the portions before saving.' : meta.notes ?? 'Adjust anything that looks off.'}</span>
          </div>
        ) : null}

        <div className="card stack">
          <div className="section-title">What’s on the plate</div>
          {items.map((item, i) => (
            <div key={i} className="item-row">
              <div className="item-top">
                <input className="item-name" value={item.name} onChange={(e) => update(i, 'name', e.target.value)} aria-label="Item name" />
                <input className="item-num" inputMode="numeric" value={item.grams ?? ''} placeholder="–"
                  onChange={(e) => update(i, 'grams', e.target.value)} aria-label={`Grams of ${item.name}`} />
                <span className="unit">g</span>
                <button type="button" className="icon-btn" aria-label={`Remove ${item.name}`}
                  onClick={() => setItems((p) => p.filter((_, idx) => idx !== i))}>×</button>
              </div>
              <div className="item-macros">
                {MACROS.map((m) => (
                  <label key={m.key} className="macro-field">
                    <span className="field-label small">{m.label}</span>
                    <input inputMode="decimal" value={String(item[m.key] ?? '')} onChange={(e) => update(i, m.key, e.target.value)} />
                  </label>
                ))}
              </div>
            </div>
          ))}
          <button type="button" className="btn" onClick={() => setItems((p) => [...p, { name: '', grams: null, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }])}>
            Add an item
          </button>
        </div>

        <div className="card stack">
          <div className="section-title">Bigger or smaller portion?</div>
          <div className="chip-row">
            {[0.5, 0.75, 1.25, 1.5].map((f) => (
              <button key={f} type="button" className="chip" onClick={() => scaleAll(f)}>×{f}</button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field-label">Which meal</span>
          <SlotChips value={slot} onChange={pickSlot} disabled={step === 'saving'} />
          {showTime ? (
            <input type="datetime-local" value={eatenAt} onChange={(e) => e.target.value && setEatenAt(e.target.value)} aria-label="Exact time eaten" />
          ) : (
            <button type="button" className="text-link" onClick={() => setShowTime(true)}>
              Set exact time ({eatenAt.slice(11, 16)})
            </button>
          )}
        </div>
        <label className="check">
          <input type="checkbox" checked={saveFrequent} onChange={(e) => setSaveFrequent(e.target.checked)} />
          <span>Save as a frequent meal for one-tap logging</span>
        </label>
        {error ? <p className="error" role="alert">{error}</p> : null}
        <button className="btn btn-primary" onClick={save} disabled={step === 'saving' || !items.length}>
          {step === 'saving' ? <><span className="spinner" aria-hidden="true" />Saving</> : 'Save meal'}
        </button>
        <button className="btn btn-quiet" onClick={() => setStep('input')} disabled={step === 'saving'}>Back to photo</button>
      </div>
    )
  }

  const estimating = step === 'estimating'
  // Frequent meals first, then recent ones not already in that list.
  const names = new Set(savedMeals.map((m) => m.name.toLowerCase()))
  const quick = [
    ...savedMeals.map((m) => ({ meal: m, copy: false, when: null as string | null })),
    ...recentMeals.filter((m) => !names.has(m.name.toLowerCase())).map((m) => ({ meal: m as SavedMeal, copy: true, when: m.when })),
  ].slice(0, 10)
  return (
    <div className="stack">
      <SlotChips value={slot} onChange={pickSlot} disabled={estimating || loggingId != null} />

      {quick.length && !estimating ? (
        <section aria-label="Eat again" className="quick-meals">
          <div className="section-title">Eat again <span className="muted">tap to log as {slot === 'Snacks' ? 'a snack' : slot.toLowerCase()}</span></div>
          <div className="quick-row">
            {quick.map(({ meal: m, copy, when }) => (
              <button key={(copy ? 'r' : 's') + m.id} type="button" className={`quick-meal${loggedId === m.id ? ' logged' : ''}`}
                onClick={() => logSaved(m, copy)} disabled={loggingId != null || loggedId != null}>
                <span className="quick-name">{m.name}</span>
                <span className="quick-meta mono">
                  {loggedId === m.id ? (
                    <><svg className="quick-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" pathLength={1} /></svg>Logged</>
                  ) : loggingId === m.id ? 'Logging…' : `${Math.round(m.kcal)} kcal · ${Math.round(m.protein_g)} g`}
                </span>
                {when ? <span className="quick-when">{when}</span> : null}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <input ref={fileInput} type="file" accept="image/*" capture="environment" hidden onChange={onPhoto} />
      <button type="button" className={`photo-btn${preview ? ' has-photo' : ''}`} onClick={() => fileInput.current?.click()}
        disabled={estimating || preparing} aria-label={preview ? 'Retake photo' : 'Take or choose a photo'}>
        {preview ? (
          <>
            <img src={preview} alt="" className="meal-photo" />
            {!estimating ? <span className="photo-retake">Retake</span> : null}
            {estimating ? <span className="scan" aria-hidden="true" /> : null}
          </>
        ) : preparing ? (
          <><span className="spinner" aria-hidden="true" /><span>Preparing photo</span></>
        ) : (
          <>
            <svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
            <span>Take or choose a photo</span>
          </>
        )}
      </button>
      <label className="field">
        <span className="field-label">Add details <span className="muted">(optional with a photo)</span></span>
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} disabled={estimating}
          placeholder="e.g. chicken rice, extra chicken, half rice, iced kopi-o kosong" />
      </label>
      {error ? (
        <div className="notice error-notice" role="alert">
          <span>{error}</span>
          {canManual ? <button type="button" className="chip" onClick={enterManually}>Enter it yourself</button> : null}
        </div>
      ) : null}

      {estimating ? (
        <div className="estimating" role="status" aria-live="polite">
          <div className="estimating-row">
            <span className="spinner" aria-hidden="true" />
            <span>{stageText(elapsed, !!photo)}</span>
            <span className="mono muted">{elapsed}s</span>
          </div>
          <button type="button" className="btn btn-quiet" onClick={() => abort.current?.abort()}>Cancel</button>
        </div>
      ) : (
        <>
          <button className="btn btn-primary" onClick={quickLog} disabled={preparing || quickSaving || (!photo && !text.trim())}>
            {quickSaving ? 'Logging…' : `Log it`}
          </button>
          <p className="note" style={{ textAlign: 'center' }}>The numbers fill in by themselves in a few seconds. You can keep going.</p>
          <button type="button" className="btn btn-quiet" onClick={estimate} disabled={preparing || quickSaving || (!photo && !text.trim())}>
            Check the numbers before saving
          </button>
        </>
      )}
      {!estimating ? (
        <button type="button" className="text-link" style={{ alignSelf: 'center' }} onClick={enterManually} disabled={quickSaving}>
          Know the numbers? Enter them yourself
        </button>
      ) : null}

    </div>
  )
}
