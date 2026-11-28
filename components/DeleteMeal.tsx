'use client'

import { useState } from 'react'

export function DeleteMeal({ id, name }: { id: string; name: string }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  async function remove() {
    setBusy(true)
    const res = await fetch(`/api/meals?id=${id}`, { method: 'DELETE' })
    if (res.ok) window.location.reload()
    else { setBusy(false); setConfirming(false) }
  }

  if (!confirming) {
    return <button type="button" className="icon-btn" aria-label={`Delete ${name}`} onClick={() => setConfirming(true)}>×</button>
  }
  return (
    <span className="chip-row">
      <button type="button" className="chip danger" onClick={remove} disabled={busy}>{busy ? '…' : 'Delete'}</button>
      <button type="button" className="chip" onClick={() => setConfirming(false)} disabled={busy}>Keep</button>
    </span>
  )
}
