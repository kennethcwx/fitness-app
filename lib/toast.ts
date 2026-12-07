'use client'

// Tiny toast system.
// showToast: shows a message on the current screen.
// flashToast: stores a message to show after the next navigation
//   (e.g. "Meal saved" once the Diet screen has loaded).

export type ToastTone = 'success' | 'error' | 'info'
export type ToastAction = { label: string; onClick: () => void }
export type ToastMessage = { text: string; tone: ToastTone; detail?: string; action?: ToastAction }

const KEY = 'fitness:flash'

export function showToast(text: string, tone: ToastTone = 'success', detail?: string, action?: ToastAction) {
  window.dispatchEvent(new CustomEvent<ToastMessage>('fitness:toast', { detail: { text, tone, detail, action } }))
}

export function flashToast(text: string, tone: ToastTone = 'success', detail?: string) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ text, tone, detail })) } catch { /* private mode */ }
}

export function takeFlash(): ToastMessage | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    sessionStorage.removeItem(KEY)
    return JSON.parse(raw) as ToastMessage
  } catch {
    return null
  }
}
