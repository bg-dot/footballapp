// Shared date helpers for the web app (the mobile app has its own copy in
// mobile/lib/format.ts since the two builds can't share modules).
//
// Locale-aware since Phase 4 (tr): the tiny relative-time unit strings live
// here rather than in the dictionaries — they're formatting glue, and keeping
// them local avoids threading a dictionary through every call site. The
// defaulted `locale` param keeps not-yet-migrated call sites compiling as
// English.

export type FmtLocale = 'en' | 'tr'

const INTL: Record<FmtLocale, string> = { en: 'en-GB', tr: 'tr-TR' }

const AGO: Record<FmtLocale, { d: string; h: string; m: string; now: string }> = {
  en: { d: '{n}d ago', h: '{n}h ago', m: '{n}m ago', now: 'just now' },
  tr: { d: '{n} gün önce', h: '{n} sa önce', m: '{n} dk önce', now: 'şimdi' },
}

/** 41213 -> "41.2k", 1900000 -> "1.9m" — poster-overlay style compact counts. */
export function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}m`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}k`
  return String(n)
}

export function timeAgo(dateStr: string, locale: FmtLocale = 'en'): string {
  const diff = Date.now() - new Date(dateStr).getTime()
  const d = Math.floor(diff / 86400000)
  const h = Math.floor(diff / 3600000)
  const m = Math.floor(diff / 60000)
  const u = AGO[locale]
  if (d > 0) return u.d.replace('{n}', String(d))
  if (h > 0) return u.h.replace('{n}', String(h))
  if (m > 0) return u.m.replace('{n}', String(m))
  return u.now
}

export function formatDateShort(dateStr: string, locale: FmtLocale = 'en'): string {
  return new Date(dateStr).toLocaleDateString(INTL[locale], {
    day: 'numeric', month: 'short', year: 'numeric',
  })
}

/** Absorbs raw toLocaleDateString/TimeString call sites as routes migrate. */
export function formatDateTime(dateStr: string, locale: FmtLocale = 'en'): string {
  return new Date(dateStr).toLocaleDateString(INTL[locale], {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}
