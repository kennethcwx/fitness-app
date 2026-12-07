'use client'

// Deletes wait a few seconds so they can be undone. The row disappears at once;
// the request goes out when the Undo window closes, or straight away if the
// app is being closed.
type Pending = { timer: ReturnType<typeof setTimeout>; run: () => Promise<void> }
const pending = new Map<string, Pending>()

export function scheduleDelete(id: string, run: () => Promise<void>, ms = 5000): () => void {
  const timer = setTimeout(() => { pending.delete(id); void run() }, ms)
  pending.set(id, { timer, run })
  return () => { clearTimeout(timer); pending.delete(id) }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    for (const p of pending.values()) { clearTimeout(p.timer); void p.run() }
    pending.clear()
  })
}
