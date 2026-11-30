// Shown instantly while any screen fetches its data. The tab bar stays in
// place from the layout, so switching tabs never looks like a blank page.
export default function Loading() {
  return (
    <main className="screen" aria-busy="true" aria-label="Loading">
      <div className="skeleton" style={{ height: 34, width: '40%' }} />
      <div className="skeleton" style={{ height: 112 }} />
      <div className="grid-2">
        <div className="skeleton" style={{ height: 96 }} />
        <div className="skeleton" style={{ height: 96 }} />
      </div>
      <div className="skeleton" style={{ height: 150 }} />
      <div className="skeleton" style={{ height: 64 }} />
    </main>
  )
}
