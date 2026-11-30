// Opens and closes its content by animating height (grid rows 0fr → 1fr),
// so nothing below it jumps. Closed content is inert: not focusable or read.
export function Collapse({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div className={`collapse${open ? ' open' : ''}`} inert={!open}>
      <div className="collapse-inner">{children}</div>
    </div>
  )
}
