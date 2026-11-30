// Re-mounts on every navigation, so each screen eases in. The tab bar lives in
// the layout and stays put.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>
}
