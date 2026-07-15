import Link from 'next/link'
import { cookies, headers } from 'next/headers'
import { LOCALE_COOKIE } from '@/lib/i18n/config'

// not-found receives no params, so the locale comes from the cookie (set by
// the switcher/detect redirect) with Accept-Language as fallback.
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

export default async function NotFound() {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()])
  const cookieLocale = cookieStore.get(LOCALE_COOKIE)?.value
  const acceptsTr = (headerStore.get('accept-language') ?? '').toLowerCase().startsWith('tr')
  const t = copy[cookieLocale === 'tr' || (!cookieLocale && acceptsTr) ? 'tr' : 'en']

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
