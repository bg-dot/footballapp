'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

// Keep the locale decision in the browser. Calling cookies()/headers() in this
// segment-level boundary makes every localized page dynamic and disables ISR.
const copy = {
  en: {
    title: 'Page not found',
    body: "This page doesn't exist — maybe the match got postponed.",
    backHome: 'Back to home',
    home: '/',
  },
  tr: {
    title: 'Sayfa bulunamadı',
    body: 'Böyle bir sayfa yok — belki maç ertelenmiştir.',
    backHome: 'Ana sayfaya dön',
    home: '/tr',
  },
}

export default function NotFound() {
  const pathname = usePathname()
  const t = copy[pathname === '/tr' || pathname.startsWith('/tr/') ? 'tr' : 'en']

  return (
    <div className="container" style={{ padding: '96px 20px', textAlign: 'center' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '28px', fontWeight: 700, color: '#eee8dc', marginBottom: '12px' }}>
        {t.title}
      </h1>
      <p style={{ fontSize: '14px', color: '#8a8278', marginBottom: '28px' }}>{t.body}</p>
      <Link
        href={t.home}
        style={{
          background: '#c8782a', color: '#1a1a1a', borderRadius: '4px',
          padding: '10px 22px', fontSize: '14px', fontWeight: 700,
        }}
      >
        {t.backHome}
      </Link>
    </div>
  )
}
