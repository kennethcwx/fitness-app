'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Camera, ChartLine, Dumbbell, Gauge, UtensilsCrossed, type LucideIcon } from 'lucide-react'

// Lives in the root layout, so it stays on screen while pages load.
// The tapped tab lights up straight away, before the next screen's data arrives.
type Tab = { href: string; label: string; Icon: LucideIcon; match: (p: string) => boolean }
const TABS: Tab[] = [
  { href: '/', label: 'Today', Icon: Gauge, match: (p) => p === '/' || p.startsWith('/body') },
  { href: '/train', label: 'Train', Icon: Dumbbell, match: (p) => p.startsWith('/train') },
  { href: '/diet', label: 'Diet', Icon: UtensilsCrossed, match: (p) => p.startsWith('/diet') || p.startsWith('/targets') },
  { href: '/trends', label: 'Trends', Icon: ChartLine, match: (p) => p.startsWith('/trends') },
]

export function TabBar() {
  const pathname = usePathname()
  const [pending, setPending] = useState<string | null>(null)
  useEffect(() => setPending(null), [pathname])
  if (pathname.startsWith('/login')) return null

  const current = pending ?? pathname
  const tab = (t: Tab) => {
    const active = t.match(current)
    return (
      <Link key={t.href} href={t.href} className={`tab${active ? ' active' : ''}${pending === t.href ? ' loading' : ''}`}
        aria-current={t.match(pathname) ? 'page' : undefined}
        onClick={() => { if (!t.match(pathname)) setPending(t.href) }}>
        <span className="tab-icon"><t.Icon size={22} strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" /></span>
        <span className="tab-label">{t.label}</span>
      </Link>
    )
  }

  return (
    <nav className="tabbar" aria-label="Main">
      {tab(TABS[0])}
      {tab(TABS[1])}
      <Link href="/log" className={`camera${current.startsWith('/log') ? ' active' : ''}`} aria-label="Log a meal"
        aria-current={pathname.startsWith('/log') ? 'page' : undefined}
        onClick={() => { if (!pathname.startsWith('/log')) setPending('/log') }}>
        <Camera size={24} strokeWidth={2} aria-hidden="true" />
      </Link>
      {tab(TABS[2])}
      {tab(TABS[3])}
    </nav>
  )
}
