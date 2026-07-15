import type { Locale } from './config'

/**
 * hreflang + canonical block for generateMetadata. Each language
 * self-canonicalizes; x-default is the unprefixed English URL.
 */
export function localizedAlternates(path: string, locale: Locale) {
  const tr = path === '/' ? '/tr' : `/tr${path}`
  return {
    canonical: locale === 'tr' ? tr : path,
    languages: { en: path, tr, 'x-default': path },
  }
}
