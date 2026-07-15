import 'server-only'
import type { Locale } from './config'

// Dictionaries are .ts modules (not .json) so messages/tr.ts can declare
// `satisfies Dictionary` — a missing or extra Turkish key fails the build.
const dictionaries = {
  en: () => import('@/messages/en').then(m => m.default),
  tr: () => import('@/messages/tr').then(m => m.default),
}

export type Dictionary = Awaited<ReturnType<(typeof dictionaries)['en']>>

export function getDictionary(locale: Locale): Promise<Dictionary> {
  return dictionaries[locale]()
}
