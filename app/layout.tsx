import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { Toaster } from 'sonner'
import { PUBLIC_APP_URL } from '@/lib/public-incident'
import './globals.css'

const geist = Geist({ subsets: ['latin'], variable: '--font-geist' })
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' })

const defaultTitle = 'Zntinel · Alerta temprana y coordinación de emergencias'
const defaultDescription =
  'Mapa global en tiempo real para reportar inundaciones, incendios, tormentas y emergencias, seguir la respuesta operativa y monitorear sensores El Niño · LatAm.'

export const metadata: Metadata = {
  metadataBase: new URL(PUBLIC_APP_URL),
  title: {
    default: defaultTitle,
    template: '%s · Zntinel',
  },
  description: defaultDescription,
  generator: 'v0.app',
  openGraph: {
    title: defaultTitle,
    description: defaultDescription,
    url: PUBLIC_APP_URL,
    siteName: 'Zntinel',
    locale: 'es_AR',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: defaultTitle,
    description: defaultDescription,
  },
  icons: {
    icon: [
      { url: '/favicon.ico', type: 'image/x-icon', sizes: '32x32' },
      { url: '/zntinel-icon.svg', type: 'image/svg+xml', sizes: 'any' },
    ],
    apple: '/zntinel-apple.png',
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="es" className={`dark bg-background ${geist.variable} ${geistMono.variable}`}>
      <body className="font-sans antialiased">
        {children}
        <Toaster position="bottom-right" />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}

