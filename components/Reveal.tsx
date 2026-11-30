'use client'

import { useEffect, useRef, useState } from 'react'

/** Adds the "revealed" class the first time its content scrolls into view, so CSS can grow bars and draw lines once. */
export function Reveal({ children, className = '', as: Tag = 'section', ...rest }: {
  children: React.ReactNode; className?: string; as?: 'section' | 'div'
} & React.HTMLAttributes<HTMLElement>) {
  const ref = useRef<HTMLElement>(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') { setShown(true); return }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setShown(true); io.disconnect() }
    }, { threshold: 0.35 })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return <Tag ref={ref as React.Ref<HTMLDivElement>} className={`reveal ${shown ? 'revealed' : ''} ${className}`} {...rest}>{children}</Tag>
}
