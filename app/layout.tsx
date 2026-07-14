import type { Metadata } from 'next'
import './globals.css'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import PageBanner from '@/components/PageBanner'
import { Analytics } from '@vercel/analytics/next'
import { siteUrl, SITE_NAME, SITE_TITLE, SITE_DESCRIPTION } from '@/lib/site'

export const metadata: Metadata = {
  // Absolute base for every relative OG/canonical URL below and in child pages
  metadataBase: new URL(siteUrl()),
  title: {
    default: SITE_TITLE,
    // Child pages set just their own part: "Arsenal 2–1 Spurs" → "Arsenal 2–1 Spurs | 90X"
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: '/',
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className="bg-[#14181c]" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <Navbar />
        <main style={{ flex: 1, paddingTop: '52px' }}>
          <PageBanner />
          {children}
        </main>
        <Footer />
        <Analytics />
      </body>
    </html>
  )
}
