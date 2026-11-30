import type { Metadata, Viewport } from 'next'
import './globals.css'
import { TabBar } from '@/components/TabBar'
import { Toaster } from '@/components/Toaster'
import { RefreshOnFocus } from '@/components/RefreshOnFocus'

export const metadata: Metadata = {
  title: 'Fitness',
  description: 'Training, recovery and food in one place',
  appleWebApp: { capable: true, title: 'Fitness', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icons/icon-32.png', apple: '/icons/icon-180.png' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Stops iOS zooming in when a field is focused; pinch-zoom still works.
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0E0F11' },
    { media: '(prefers-color-scheme: light)', color: '#F3F4F6' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;800&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;700&display=swap"
        />
      </head>
      <body>
        {children}
        <TabBar />
        <Toaster />
        <RefreshOnFocus />
      </body>
    </html>
  )
}
