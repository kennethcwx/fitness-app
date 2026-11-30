// Estimates a meal's contents from a photo and/or a short description.
// Providers: Gemini (free tier) or Claude (pay per use). Picked by the
// FOOD_AI_PROVIDER env var, else whichever key is set (Gemini first).

export type MealItem = {
  name: string
  grams: number | null
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
}

export type MealEstimate = {
  title: string
  items: MealItem[]
  confidence: 'low' | 'medium' | 'high'
  notes: string | null
}

export type EstimateInput = { imageBase64?: string; mimeType?: string; text?: string }

const PROMPT = `You estimate nutrition for a meal logged by someone in Singapore who is doing strength training and running.
Identify each component of the meal (from the photo and/or description) and estimate its portion in grams and its calories, protein, carbs and fat.
Assume local portion sizes for hawker and food-court dishes (e.g. chicken rice, nasi lemak, mee pok, economy rice) unless the description says otherwise.
If the description gives quantities ("2 eggs", "large bowl", "extra chicken", "half rice"), follow them exactly.
Round grams and kcal to whole numbers and macros to 1 decimal place.
Reply with JSON only, no markdown, in exactly this shape:
{"title": "short meal name", "items": [{"name": "...", "grams": 0, "kcal": 0, "protein_g": 0, "carbs_g": 0, "fat_g": 0}], "confidence": "low|medium|high", "notes": "one short sentence on the main uncertainty, or null"}`

function provider(): 'gemini' | 'claude' {
  const chosen = process.env.FOOD_AI_PROVIDER
  if (chosen === 'claude' || chosen === 'gemini') return chosen
  if (process.env.GEMINI_API_KEY) return 'gemini'
  if (process.env.ANTHROPIC_API_KEY) return 'claude'
  throw new Error('No food AI key set. Add GEMINI_API_KEY (or ANTHROPIC_API_KEY) in Vercel.')
}

function parseEstimate(text: string): MealEstimate {
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)
  const raw = JSON.parse(json) as Partial<MealEstimate>
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0)
  const items = (raw.items ?? []).map((i) => ({
    name: String(i.name ?? 'Item'),
    grams: i.grams == null ? null : Math.round(n(i.grams)),
    kcal: Math.round(n(i.kcal)),
    protein_g: Math.round(n(i.protein_g) * 10) / 10,
    carbs_g: Math.round(n(i.carbs_g) * 10) / 10,
    fat_g: Math.round(n(i.fat_g) * 10) / 10,
  }))
  if (!items.length) throw new Error('The AI could not identify any food. Try adding a short description.')
  const confidence = ['low', 'medium', 'high'].includes(String(raw.confidence)) ? (raw.confidence as MealEstimate['confidence']) : 'medium'
  return { title: String(raw.title ?? 'Meal'), items, confidence, notes: raw.notes ? String(raw.notes) : null }
}

/** The AI service is busy or down. The log screen offers manual entry for this. */
export class EstimateUnavailable extends Error {}

const BUSY = new Set([429, 500, 502, 503, 504])
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// Free-tier Gemini often returns 503 "high demand". Each model has its own
// capacity, so: try the main model twice, then the lighter models.
function geminiModels(): string[] {
  const list = [process.env.GEMINI_MODEL || 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']
  return [...new Set(list)]
}

async function viaGemini(input: EstimateInput): Promise<string> {
  const parts: Record<string, unknown>[] = [{ text: PROMPT }]
  if (input.text) parts.push({ text: `Description: ${input.text}` })
  if (input.imageBase64) parts.push({ inline_data: { mime_type: input.mimeType ?? 'image/jpeg', data: input.imageBase64 } })

  // Minimal thinking is enough to read a plate and much faster. If a model
  // rejects that level, retry once with the model's default.
  const thinkingLevel = process.env.GEMINI_THINKING_LEVEL || 'minimal'
  const call = (model: string, withThinking: boolean) =>
    fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
      signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          ...(withThinking ? { thinkingConfig: { thinkingLevel } } : {}),
        },
      }),
    })

  const started = Date.now()
  let lastStatus = 0
  for (const [i, model] of geminiModels().entries()) {
    const attempts = i === 0 ? 2 : 1
    for (let a = 0; a < attempts; a++) {
      if (Date.now() - started > 40_000) break // leave time to answer before the request times out
      let res: Response
      try {
        res = await call(model, true)
        if (res.status === 400) res = await call(model, false)
      } catch {
        lastStatus = 504 // timed out or connection dropped
        continue
      }
      if (res.ok) {
        const body = await res.json().catch(() => ({}))
        const text = body?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? ''
        if (text) return text
        lastStatus = 502
        continue
      }
      lastStatus = res.status
      if (res.status === 404) break // model name not available on this key: try the next one
      if (!BUSY.has(res.status)) {
        const body = await res.json().catch(() => ({}))
        throw new Error(`Gemini error ${res.status}: ${JSON.stringify(body).slice(0, 200)}`)
      }
      if (a < attempts - 1) await sleep(1200)
    }
  }
  throw new EstimateUnavailable(`Gemini busy (last status ${lastStatus})`)
}

async function viaClaude(input: EstimateInput): Promise<string> {
  const model = process.env.CLAUDE_MODEL || 'claude-haiku-5-5'
  const content: Record<string, unknown>[] = []
  if (input.imageBase64) {
    content.push({ type: 'image', source: { type: 'base64', media_type: input.mimeType ?? 'image/jpeg', data: input.imageBase64 } })
  }
  content.push({ type: 'text', text: PROMPT + (input.text ? `\n\nDescription: ${input.text}` : '') })

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY ?? '',
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({ model, max_tokens: 1200, messages: [{ role: 'user', content }] }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`Claude error ${res.status}: ${JSON.stringify(body).slice(0, 300)}`)
  const text = (body?.content ?? []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('')
  if (!text) throw new Error('Claude returned no answer.')
  return text
}

export async function estimateMeal(input: EstimateInput): Promise<{ provider: string; estimate: MealEstimate; raw: string }> {
  if (!input.imageBase64 && !input.text?.trim()) throw new Error('Add a photo or a description.')
  const p = provider()
  try {
    const raw = p === 'gemini' ? await viaGemini(input) : await viaClaude(input)
    return { provider: p, estimate: parseEstimate(raw), raw }
  } catch (err) {
    // If Gemini is busy and a Claude key is set, use Claude instead.
    if (err instanceof EstimateUnavailable && p === 'gemini' && process.env.ANTHROPIC_API_KEY) {
      const raw = await viaClaude(input)
      return { provider: 'claude', estimate: parseEstimate(raw), raw }
    }
    throw err
  }
}
