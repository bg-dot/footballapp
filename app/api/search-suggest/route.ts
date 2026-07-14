import { NextResponse } from 'next/server'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { rateLimit, clientIp, tooManyRequests } from '@/lib/rate-limit'
import { playerSearchOrFilter } from '@/lib/slugify'

const MAX_QUERY_LENGTH = 60

// Grouped live suggestions for the navbar search dropdown:
// teams, competitions, members and a few recent matches of the
// best-matching team. Kept small — this fires on every keystroke
// (debounced client-side).
export async function GET(request: Request) {
  if (!(await rateLimit(`suggest:${clientIp(request)}`, 60, 60_000))) {
    return tooManyRequests()
  }

  const { searchParams } = new URL(request.url)
  const q = searchParams.get('q')?.trim().slice(0, MAX_QUERY_LENGTH)

  if (!q || q.length < 2) {
    return NextResponse.json({ teams: [], competitions: [], users: [], players: [], matches: [] })
  }

  const supabase = createSupabaseAdminClient()
  const pattern = `%${q}%`
  const playerOr = playerSearchOrFilter(q)

  const [teamsRes, compsRes, usersRes, playersRes] = await Promise.all([
    supabase.from('teams').select('id, name, logo_url').ilike('name', pattern).order('name').limit(5),
    supabase.from('competitions').select('name, slug, logo_url').ilike('name', pattern).order('name').limit(3),
    supabase.from('users').select('username, avatar_url').ilike('username', pattern).order('username').limit(3),
    // Players match name + accent-free slug ("mbappe" → "K. Mbappé"), most-capped first.
    playerOr
      ? supabase.from('players').select('name, slug, current_team:teams(name, logo_url)').or(playerOr).order('appearances', { ascending: false }).limit(4)
      : Promise.resolve({ data: [] }),
  ])

  const teams = teamsRes.data ?? []

  // Recent matches of the best-matching team
  let matches: unknown[] = []
  if (teams.length > 0) {
    const { data } = await supabase
      .from('matches')
      .select(`
        id, home_score, away_score, status, kickoff_at,
        home_team:teams!matches_home_team_id_fkey(name),
        away_team:teams!matches_away_team_id_fkey(name),
        season:seasons(competition:competitions(name))
      `)
      .or(`home_team_id.eq.${teams[0].id},away_team_id.eq.${teams[0].id}`)
      .order('kickoff_at', { ascending: false })
      .limit(3)
    matches = data ?? []
  }

  return NextResponse.json({
    teams,
    competitions: compsRes.data ?? [],
    users: usersRes.data ?? [],
    players: playersRes.data ?? [],
    matches,
  })
}
