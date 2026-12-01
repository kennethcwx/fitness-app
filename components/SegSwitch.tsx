'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useSlidingIndicator } from '@/components/SlidingIndicator'

// Segmented switch whose thumb slides to the tapped option straight away,
// while the next screen loads.
export function SegSwitch({ options, value, label }: { options: { value: string; label: string; href: string }[]; value: string; label: string }) {
  const [picked, setPicked] = useState(value)
  const [last, setLast] = useState(value)
  if (value !== last) { setLast(value); setPicked(value) }
  const thumb = useSlidingIndicator<HTMLSpanElement>('a.on', [picked])
  return (
    <span className={`seg-switch${thumb.ready ? ' live' : ''}`} role="group" aria-label={label} ref={thumb.ref}>
      <span className={`seg-thumb${thumb.ready ? ' ready' : ''}`} style={thumb.style} aria-hidden="true" />
      {options.map((o) => (
        <Link key={o.value} href={o.href} scroll={false} className={picked === o.value ? 'on' : ''}
          aria-current={value === o.value ? 'page' : undefined} onClick={() => setPicked(o.value)}>{o.label}</Link>
      ))}
    </span>
  )
}
