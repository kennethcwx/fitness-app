import type { LucideIcon } from 'lucide-react'

// The one header every card uses: small icon, title, and optional detail on the right.
export function CardHead({ icon: Icon, title, meta, tone }: {
  icon: LucideIcon; title: string; meta?: React.ReactNode; tone?: 'accent' | 'alt' | 'recover'
}) {
  return (
    <div className="card-title">
      <span className={`card-title-icon${tone ? ` ${tone}` : ''}`} aria-hidden="true"><Icon size={16} strokeWidth={2} /></span>
      <span className="card-title-text">{title}</span>
      {meta ? <span className="card-title-meta">{meta}</span> : null}
    </div>
  )
}
