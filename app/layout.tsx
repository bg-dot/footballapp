import type { Metadata } from 'next'
import './globals.css'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import PageBanner from '@/components/PageBanner'

export const metadata: Metadata = {
  title: '90X - Track Football. Share Football.',
  description: 'The football match diary. Track every match you watch, rate it, review it and share it.',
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
      </body>
    </html>
  )
}
