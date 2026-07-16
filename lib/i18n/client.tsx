'use client'

// Client-side locale context. Deliberately small: only global chrome
// (Navbar/Footer/common) reads from context — route-level client components
// receive their dictionary namespace as a prop from their server page, so
// the client bundle never carries the whole dictionary.

import { createContext, useContext } from 'react'
import { type Locale, defaultLocale, localeHref } from './config'

export type ClientMessages = {
  nav: Record<string, string>
  footer: Record<string, string>
  common: Record<string, string>
  search: Record<string, string>
}

const I18nContext = createContext<{ locale: Locale; messages: ClientMessages } | null>(null)

export function I18nProvider({
  locale,
  messages,
  children,
}: {
  locale: Locale
  messages: ClientMessages
  children: React.ReactNode
}) {
  return (
    <I18nContext.Provider value={{ locale, messages }}>{children}</I18nContext.Provider>
  )
}

export function useLocale(): Locale {
  return useContext(I18nContext)?.locale ?? defaultLocale
}

export function useMessages(): ClientMessages {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useMessages must be used inside I18nProvider')
  return ctx.messages
}

/** Locale-aware href builder: useLocaleHref()('/match/1') → '/tr/match/1' on tr. */
export function useLocaleHref(): (path: string) => string {
  const locale = useLocale()
  return (path: string) => localeHref(locale, path)
}
