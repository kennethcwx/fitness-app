'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { takeFlash, type ToastMessage } from '@/lib/toast'

export function Toaster() {
  const pathname = usePathname()
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function show(t: ToastMessage) {
    setToast(t)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast(null), t.tone === 'error' ? 7000 : t.action ? 5000 : 4000)
  }

  useEffect(() => {
    const onToast = (e: Event) => show((e as CustomEvent<ToastMessage>).detail)
    window.addEventListener('fitness:toast', onToast)
    return () => window.removeEventListener('fitness:toast', onToast)
  }, [])

  // Messages queued before a navigation show once the new screen is up.
  useEffect(() => {
    const flash = takeFlash()
    if (flash) show(flash)
  }, [pathname])

  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toast ? (
        <div className={`toast ${toast.tone}`} key={toast.text + (toast.detail ?? '')}>
          <button type="button" className="toast-main" onClick={() => setToast(null)} aria-label={`${toast.text}. Dismiss`}>
            <span className="toast-icon" aria-hidden="true">{toast.tone === 'error' ? '!' : toast.tone === 'info' ? 'i' : '✓'}</span>
            <span className="toast-body">
              <span className="toast-text">{toast.text}</span>
              {toast.detail ? <span className="toast-detail">{toast.detail}</span> : null}
            </span>
          </button>
          {toast.action ? (
            <button type="button" className="toast-action" onClick={() => { toast.action!.onClick(); setToast(null) }}>{toast.action.label}</button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
