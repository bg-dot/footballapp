import { createSupabaseAdminClient } from '@/lib/supabase-server'

// Daily game: everyone gets the same finished match each UTC day and
// guesses the score. Selection is deterministic: hash(day) picks an offset
// into matches that finished before today (so the pool is stable all day).
// The mobile app mirrors this exact algorithm (mobile/lib/daily.ts).

export type DailyMatch = {
  id: string
  kickoff_at: string
  venue: string | null
  home: string
  away: string
  homeLogo: string | null
  awayLogo: string | null
  competition: string | null
  seasonYear: string | null
  home_score: number
  away_score: number
}

export function todayUTC(): string {
  return new Date().toISOString().slice(0, 10)
}

export function dayHash(day: string): number {
  let hash = 0
  for (let i = 0; i < day.length; i++) {
    hash = (hash * 31 + day.charCodeAt(i)) >>> 0
  }
  return hash
}

export async function getDailyMatch(day: string): Promise<DailyMatch | null> {
  const supabase = createSupabaseAdminClient()
  const dayStart = `${day}T00:00:00Z`

  const { count } = await supabase
    .from('matches')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'finished')
    .not('home_score', 'is', null)
    .lt('kickoff_at', dayStart)

  if (!count || count === 0) return null
  const index = dayHash(day) % count

  const { data } = await supabase
    .from('matches')
    .select(`
      id, kickoff_at, venue, home_score, away_score,
      home_team:teams!matches_home_team_id_fkey(name, logo_url),
      away_team:teams!matches_away_team_id_fkey(name, logo_url),
      season:seasons(year, competition:competitions(name))
    `)
    .eq('status', 'finished')
    .not('home_score', 'is', null)
    .lt('kickoff_at', dayStart)
    .order('kickoff_at', { ascending: true })
    .order('id', { ascending: true })
    .range(index, index)

  const m = (data?.[0] ?? null) as Record<string, any> | null // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!m) return null
  return {
    id: m.id,
    kickoff_at: m.kickoff_at,
    venue: m.venue ?? null,
    home: m.home_team?.name ?? 'Home',
    away: m.away_team?.name ?? 'Away',
    homeLogo: m.home_team?.logo_url ?? null,
    awayLogo: m.away_team?.logo_url ?? null,
    competition: m.season?.competition?.name ?? null,
    seasonYear: m.season?.year ?? null,
    home_score: m.home_score,
    away_score: m.away_score,
  }
}

export function dailyPoints(guessH: number, guessA: number, actualH: number, actualA: number): number {
  if (guessH === actualH && guessA === actualA) return 2
  if (Math.sign(guessH - guessA) === Math.sign(actualH - actualA)) return 1
  return 0
}

export type DailyDistribution = { total: number; exact: number; close: number; miss: number }

// "How everyone else did today" — read with the admin client since
// user_daily_plays' RLS policy ("daily: own all") restricts normal clients
// to their own rows; this needs every player's row for the day.
export async function getDailyDistribution(day: string): Promise<DailyDistribution> {
  const supabase = createSupabaseAdminClient()
  const { data } = await supabase
    .from('user_daily_plays')
    .select('points')
    .eq('day', day)

  const dist: DailyDistribution = { total: 0, exact: 0, close: 0, miss: 0 }
  for (const row of data ?? []) {
    dist.total++
    if (row.points === 2) dist.exact++
    else if (row.points === 1) dist.close++
    else dist.miss++
  }
  return dist
}

/** Consecutive played days ending today or yesterday. */
export function computeDailyStreak(days: string[], today: string): number {
  const played = new Set(days)
  let cursor = new Date(`${today}T00:00:00Z`)
  if (!played.has(cursor.toISOString().slice(0, 10))) {
    cursor = new Date(cursor.getTime() - 86400000)
    if (!played.has(cursor.toISOString().slice(0, 10))) return 0
  }
  let streak = 0
  while (played.has(cursor.toISOString().slice(0, 10))) {
    streak++
    cursor = new Date(cursor.getTime() - 86400000)
  }
  return streak
}
