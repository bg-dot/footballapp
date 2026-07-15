'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useLocale } from '@/lib/i18n/client'
import { LOCALE_COOKIE, localeHref, splitLocale, type Locale } from '@/lib/i18n/config'

// EN/TR toggle. Sets the locale cookie (so the proxy remembers the choice on
// unprefixed links) and navigates to the same page in the other language.
export default function LocaleSwitcher() {
  const active = useLocale()
  const pathname = usePathname()
  const router = useRouter()

  function switchTo(next: Locale) {
    if (next === active) return
    document.cookie = `${LOCALE_COOKIE}=${next};path=/;max-age=31536000;samesite=lax`
    const { path } = splitLocale(pathname)
    router.push(localeHref(next, path))
    router.refresh()
  }

  const btn = (l: Locale, label: string) => (
    <button
      onClick={() => switchTo(l)}
      aria-pressed={active === l}
      style={{
        background: 'transparent',
        border: 'none',
        padding: '2px 4px',
        fontSize: '11px',
        fontWeight: 700,
        letterSpacing: '0.04em',
        cursor: active === l ? 'default' : 'pointer',
        color: active === l ? '#eee8dc' : '#6a6460',
      }}
    >
      {label}
    </button>
  )

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
      {btn('en', 'EN')}
      <span style={{ color: '#3a3a3a', fontSize: '11px' }}>/</span>
      {btn('tr', 'TR')}
    </span>
  )
}
