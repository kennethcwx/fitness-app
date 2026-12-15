// Loading placeholders shaped like each screen, so content lands where you're
// already looking. The tab bar stays put from the layout.
const S = ({ h, w, r }: { h: number; w?: string; r?: number }) => <div className="skeleton" style={{ height: h, width: w, borderRadius: r }} />
const Head = ({ meta = true }: { meta?: boolean }) => (
  <div className="page-header"><S h={34} w="38%" />{meta ? <S h={14} w="22%" /> : null}</div>
)

export function TodaySkeleton() {
  return (
    <main className="screen" aria-busy="true" aria-label="Loading">
      <Head /><S h={20} w="55%" />
      <S h={250} r={18} />
      <S h={14} w="22%" />
      <div className="grid-2"><S h={108} r={16} /><S h={108} r={16} /></div>
      <S h={14} w="18%" />
      <S h={170} r={16} />
    </main>
  )
}

export function TrainSkeleton() {
  return (
    <main className="screen" aria-busy="true" aria-label="Loading">
      <Head /><S h={140} r={18} /><S h={380} r={16} /><S h={90} r={16} /><S h={90} r={16} />
    </main>
  )
}

export function DietSkeleton() {
  return (
    <main className="screen" aria-busy="true" aria-label="Loading">
      <Head /><S h={70} r={16} /><S h={210} r={16} /><S h={14} w="24%" /><S h={150} r={16} /><S h={48} r={14} />
    </main>
  )
}

export function TrendsSkeleton() {
  return (
    <main className="screen" aria-busy="true" aria-label="Loading">
      <Head /><S h={200} r={18} /><S h={230} r={16} />
      <div className="grid-2"><S h={140} r={16} /><S h={140} r={16} /></div>
      <S h={230} r={16} />
    </main>
  )
}

// Log: slot chips, the Eat-again row, then the photo area. Shows the instant
// the camera tab is tapped instead of a blank wait.
export function LogSkeleton() {
  return (
    <main className="screen" aria-busy="true" aria-label="Loading">
      <Head meta={false} />
      <div className="slot-chips"><S h={40} r={999} /><S h={40} r={999} /><S h={40} r={999} /><S h={40} r={999} /></div>
      <S h={14} w="30%" />
      <div style={{ display: 'flex', gap: 8 }}><S h={76} w="148px" r={14} /><S h={76} w="148px" r={14} /></div>
      <S h={220} r={16} />
    </main>
  )
}
