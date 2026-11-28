type Tab = 'today' | 'train' | 'diet' | 'trends'

export function TabBar({ current }: { current: Tab }) {
  const link = (tab: Tab, href: string, label: string) => (
    <a href={href} aria-current={current === tab ? 'page' : undefined}>{label}</a>
  )
  return (
    <nav className="tabbar" aria-label="Main">
      {link('today', '/', 'TODAY')}
      {link('train', '/train', 'TRAIN')}
      <a href="/log" className="camera" aria-label="Log meal with camera">
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0E0F11"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
          <circle cx="12" cy="13" r="3.5" />
        </svg>
      </a>
      {link('diet', '/diet', 'DIET')}
      {link('trends', '/trends', 'TRENDS')}
    </nav>
  )
}
