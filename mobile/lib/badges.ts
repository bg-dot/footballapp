// Badges and weekly streaks computed from a user's match logs.
// Pure functions, shared logic with the mobile app (mobile/lib/badges.ts).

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

export function computeBadges(logs: BadgeLog[]): Badge[] {
  const badges: Badge[] = []
  const count = logs.length

  if (count >= 1) badges.push({ icon: '🥅', name: 'First Whistle', description: 'Logged a first match' })
  if (count >= 10) badges.push({ icon: '📺', name: 'Regular', description: '10 matches logged' })
  if (count >= 50) badges.push({ icon: '🎖️', name: 'Half Century', description: '50 matches logged' })
  if (count >= 100) badges.push({ icon: '💯', name: 'Centurion', description: '100 matches logged' })
  if (count >= 250) badges.push({ icon: '🏆', name: 'Obsessed', description: '250 matches logged' })

  const competitions = new Set(logs.map(l => l.competition_slug).filter(Boolean))
  if (competitions.size >= 3) badges.push({ icon: '✈️', name: 'Tourist', description: 'Watched 3 different competitions' })
  if (competitions.size >= 6) badges.push({ icon: '🌍', name: 'Globetrotter', description: 'Watched 6 different competitions' })

  const nightMatches = logs.filter(l => {
    if (!l.kickoff_at) return false
    const hour = new Date(l.kickoff_at).getUTCHours()
    return hour >= 20 || hour < 3
  })
  if (nightMatches.length >= 5) {
    badges.push({ icon: '🦉', name: 'Night Owl', description: '5 late kick-offs watched' })
  }

  const streak = computeStreak(logs)
  if (streak >= 4) badges.push({ icon: '🔥', name: 'On Fire', description: '4 week logging streak' })

  return badges
}
