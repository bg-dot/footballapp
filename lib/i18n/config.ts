// Locale routing rules, shared by proxy.ts, server components and client code.
// English is the default and is NEVER URL-prefixed (SEO: the indexed URLs
// stay exactly as they are); Turkish lives under /tr.

export const locales = ['en', 'tr'] as const
export type Locale = (typeof locales)[number]
export const defaultLocale: Locale = 'en'
export const LOCALE_COOKIE = 'NEXT_LOCALE'

export function hasLocale(l: string): l is Locale {
  return (locales as readonly string[]).includes(l)
}

/** '/tr/match/1' → { locale: 'tr', path: '/match/1' }; '/match/1' → { locale: null, path: '/match/1' } */
export function splitLocale(pathname: string): { locale: Locale | null; path: string } {
  for (const l of locales) {
    if (pathname === `/${l}`) return { locale: l, path: '/' }
    if (pathname.startsWith(`/${l}/`)) return { locale: l, path: pathname.slice(l.length + 1) }
  }
  return { locale: null, path: pathname }
}

/** localeHref('tr', '/match/1') → '/tr/match/1'; localeHref('en', p) → p (en never prefixed) */
export function localeHref(locale: Locale, path: string): string {
  if (locale === 'en') return path
  return path === '/' ? `/${locale}` : `/${locale}${path}`
}
