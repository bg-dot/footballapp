// Wordle-style share text for the daily game.
// MUST mirror the web version (lib/daily-share.ts) so web and mobile shares
// look identical — same epoch, same wording.

const EPOCH = Date.UTC(2026, 0, 1)

export function dailyDayNumber(day: string): number {
  const t = Date.parse(`${day}T00:00:00Z`)
  return Math.max(1, Math.floor((t - EPOCH) / 86_400_000) + 1)
}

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
