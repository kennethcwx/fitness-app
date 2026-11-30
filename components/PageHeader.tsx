// The same header on every screen: title on the left, one line of context on the right.
export function PageHeader({ title, meta, children }: { title: string; meta?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="page-header">
      <h1 className="display">{title}</h1>
      {meta ? <span className="page-meta">{meta}</span> : null}
      {children}
    </header>
  )
}
