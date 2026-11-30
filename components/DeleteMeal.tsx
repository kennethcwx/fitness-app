'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { showToast } from '@/lib/toast'

export function DeleteMeal({ id, name }: { id: string; name: string }) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  async function remove() {
    setBusy(true)
    try {
      const res = await fetch(`/api/meals?id=${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error()
      showToast(`Deleted ${name}`, 'success')
      router.refresh()
    } catch {
      showToast(`${name} wasn’t deleted. Try again.`, 'error')
      setBusy(false)
      setConfirming(false)
    }
  }

  if (!confirming) {
    return <button type="button" className="icon-btn" aria-label={`Delete ${name}`} onClick={() => setConfirming(true)}>×</button>
  }
  return (
    <span className="chip-row">
      <button type="button" className="chip danger" onClick={remove} disabled={busy}>{busy ? 'Deleting…' : 'Delete'}</button>
      <button type="button" className="chip" onClick={() => setConfirming(false)} disabled={busy}>Keep</button>
    </span>
  )
}
