import { TabBar } from '@/components/TabBar'

export function ComingSoon({ title, step, tab }: { title: string; step: string; tab: 'today' | 'train' | 'diet' | 'trends' }) {
  return (
    <>
      <main className="screen">
        <header className="header"><h1 className="display">{title}</h1></header>
        <section className="card"><p className="muted">Built in {step}.</p></section>
      </main>
      <TabBar current={tab} />
    </>
  )
}
