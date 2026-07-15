// Badges and weekly streaks computed from a user's match logs.
// Pure functions, shared logic with the mobile app (mobile/lib/badges.ts —
// which stays English; only the web copy is locale-keyed).

export type BadgeLog = {
  watched_at: string
  kickoff_at?: string | null
  competition_slug?: string | null
}

export type Badge = {
  icon: string
  name: string
  description: string
}

// Monday of the ISO week, as a yyyy-mm-dd key
function weekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() - day + 1)
  return d.toISOString().slice(0, 10)
}

/** Consecutive weeks (ending this week or last week) with at least one logged match. */
export function computeStreak(logs: BadgeLog[]): number {
  if (logs.length === 0) return 0
  const weeks = new Set(logs.map(l => weekKey(new Date(l.watched_at))))

  let cursor = new Date()
  // A streak is still alive if the user logged something last week
  if (!weeks.has(weekKey(cursor))) {
    cursor = new Date(cursor.getTime() - 7 * 86400000)
    if (!weeks.has(weekKey(cursor))) return 0
  }

  let streak = 0
  while (weeks.has(weekKey(cursor))) {
    streak++
    cursor = new Date(cursor.getTime() - 7 * 86400000)
  }
  return streak
}

type BadgeLocale = 'en' | 'tr'

const BADGE_COPY: Record<string, Record<BadgeLocale, { name: string; description: string }>> = {
  firstWhistle: {
    en: { name: 'First Whistle', description: 'Logged a first match' },
    tr: { name: 'İlk Düdük', description: 'İlk maçını kaydetti' },
  },
  regular: {
    en: { name: 'Regular', description: '10 matches logged' },
    tr: { name: 'Müdavim', description: '10 maç kaydedildi' },
  },
  halfCentury: {
    en: { name: 'Half Century', description: '50 matches logged' },
    tr: { name: 'Yarım Asırlık', description: '50 maç kaydedildi' },
  },
  centurion: {
    en: { name: 'Centurion', description: '100 matches logged' },
    tr: { name: 'Yüzler Kulübü', description: '100 maç kaydedildi' },
  },
  obsessed: {
    en: { name: 'Obsessed', description: '250 matches logged' },
    tr: { name: 'Tutkun', description: '250 maç kaydedildi' },
  },
  tourist: {
    en: { name: 'Tourist', description: 'Watched 3 different competitions' },
    tr: { name: 'Turist', description: '3 farklı turnuva izledi' },
  },
  globetrotter: {
    en: { name: 'Globetrotter', description: 'Watched 6 different competitions' },
    tr: { name: 'Dünya Gezgini', description: '6 farklı turnuva izledi' },
  },
  nightOwl: {
    en: { name: 'Night Owl', description: '5 late kick-offs watched' },
    tr: { name: 'Gece Kuşu', description: '5 geç saat maçı izledi' },
  },
  onFire: {
    en: { name: 'On Fire', description: '4 week logging streak' },
    tr: { name: 'Alev Aldı', description: '4 haftalık kayıt serisi' },
  },
}

export function computeBadges(logs: BadgeLog[], locale: BadgeLocale = 'en'): Badge[] {
  const badges: Badge[] = []
  const count = logs.length
  const t = (key: string) => BADGE_COPY[key][locale]

  if (count >= 1) badges.push({ icon: '🥅', ...t('firstWhistle') })
  if (count >= 10) badges.push({ icon: '📺', ...t('regular') })
  if (count >= 50) badges.push({ icon: '🎖️', ...t('halfCentury') })
  if (count >= 100) badges.push({ icon: '💯', ...t('centurion') })
  if (count >= 250) badges.push({ icon: '🏆', ...t('obsessed') })

  const competitions = new Set(logs.map(l => l.competition_slug).filter(Boolean))
  if (competitions.size >= 3) badges.push({ icon: '✈️', ...t('tourist') })
  if (competitions.size >= 6) badges.push({ icon: '🌍', ...t('globetrotter') })

  const nightMatches = logs.filter(l => {
    if (!l.kickoff_at) return false
    const hour = new Date(l.kickoff_at).getUTCHours()
    return hour >= 20 || hour < 3
  })
  if (nightMatches.length >= 5) {
    badges.push({ icon: '🦉', ...t('nightOwl') })
  }

  const streak = computeStreak(logs)
  if (streak >= 4) badges.push({ icon: '🔥', ...t('onFire') })

  return badges
}
