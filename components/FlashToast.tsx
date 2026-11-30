'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { showToast } from '@/lib/toast'

// Shows a toast once after a server action redirects back with a message,
// then strips the message from the URL so a refresh doesn't repeat it.
export function FlashToast({ message, tone = 'success' }: { message: string; tone?: 'success' | 'error' }) {
  const router = useRouter()
  const pathname = usePathname()
  useEffect(() => {
    // Wait a tick so the Toaster (mounted after the page) is listening.
    const t = setTimeout(() => showToast(message, tone), 0)
    router.replace(pathname, { scroll: false })
    return () => clearTimeout(t)
  }, [message, tone, router, pathname])
  return null
}
