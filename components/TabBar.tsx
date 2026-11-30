'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

// Lives in the root layout, so it stays on screen while pages load.
// Next's Link switches screens without reloading the app and prefetches
// each tab in the background.
const TABS = [
  { href: '/', label: 'Today', match: (p: string) => p === '/' || p.startsWith('/body') },
  { href: '/train', label: 'Train', match: (p: string) => p.startsWith('/train') },
  { href: '/diet', label: 'Diet', match: (p: string) => p.startsWith('/diet') || p.startsWith('/targets') },
  { href: '/trends', label: 'Trends', match: (p: string) => p.startsWith('/trends') },
]

export function TabBar() {
  const pathname = usePathname()
  if (pathname.startsWith('/login')) return null
  const [today, train, diet, trends] = TABS
  const link = (t: (typeof TABS)[number]) => (
    <Link href={t.href} aria-current={t.match(pathname) ? 'page' : undefined}>{t.label}</Link>
  )
  return (
    <nav className="tabbar" aria-label="Main">
      {link(today)}
      {link(train)}
      <Link href="/log" className="camera" aria-label="Log a meal" aria-current={pathname.startsWith('/log') ? 'page' : undefined}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0E0F11"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
          <circle cx="12" cy="13" r="3.5" />
        </svg>
      </Link>
      {link(diet)}
      {link(trends)}
    </nav>
  )
}
