import { match } from '@formatjs/intl-localematcher'
import Negotiator from 'negotiator'
import { locales, defaultLocale, type Locale } from './config'

/** Best matching supported locale for an Accept-Language header. */
export function negotiateLocale(acceptLanguage: string | null): Locale {
  if (!acceptLanguage) return defaultLocale
  try {
    const languages = new Negotiator({
      headers: { 'accept-language': acceptLanguage },
    }).languages()
    return match(languages, locales as unknown as string[], defaultLocale) as Locale
  } catch {
    return defaultLocale
  }
}
