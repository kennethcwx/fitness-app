import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'

// Empty screens say what to do next, with the button to do it.
export function EmptyState({ icon: Icon, title, body, action }: {
  icon: LucideIcon; title: string; body?: string; action?: { label: string; href: string }
}) {
  return (
    <div className="empty">
      <span className="empty-icon" aria-hidden="true"><Icon size={22} strokeWidth={1.75} /></span>
      <p className="empty-title">{title}</p>
      {body ? <p className="empty-body">{body}</p> : null}
      {action ? <Link href={action.href} className="btn btn-primary btn-link empty-action">{action.label}</Link> : null}
    </div>
  )
}
