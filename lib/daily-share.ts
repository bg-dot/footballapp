// Wordle-style share text for the daily game. Pure module (no server
// imports) so the client component can use it; the mobile app mirrors it in
// mobile/lib/daily-share.ts, same as lib/daily.ts.

// Day numbering epoch — day #1. Changing this renumbers everyone's shares.
const EPOCH = Date.UTC(2026, 0, 1)

export function dailyDayNumber(day: string): number {
  const t = Date.parse(`${day}T00:00:00Z`)
  return Math.max(1, Math.floor((t - EPOCH) / 86_400_000) + 1)
}

/**
 * Builds the copy-paste share stanza. Deliberately never includes the actual
 * score — spoiling the answer would kill the "can you beat me?" loop.
 *
 *   90X Daily #195 ⚽ 🟩 Exact score!
 *   🔥 7-day streak
 *   https://…/daily
 */
export function buildShareText(
  day: string,
  points: number,
  streak: number,
  url: string
): string {
  const grade =
    points === 2 ? '🟩 Exact score!' : points === 1 ? '🟨 Right result' : '🟥 Missed it'
  const lines = [`90X Daily #${dailyDayNumber(day)} ⚽ ${grade}`]
  if (streak > 1) lines.push(`🔥 ${streak}-day streak`)
  lines.push(url)
  return lines.join('\n')
}
