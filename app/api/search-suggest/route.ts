import { NextResponse } from 'next/server'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { rateLimit, clientIp, tooManyRequests } from '@/lib/rate-limit'
import { slugifyPlayerName } from '@/lib/slugify'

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
  const slugQ = slugifyPlayerName(q)

  // Relevance-ranked via pg_trgm similarity() instead of alphabetical
  // ILIKE (scripts/migrate-search-trgm.sql) — typo-tolerant ("mesi" finds
  // "Messi") and ranks the best match first instead of A-Z.
  const [teamsRes, compsRes, usersRes, playersRes] = await Promise.all([
    supabase.rpc('search_teams', { q, max_rows: 5 }),
    supabase.rpc('search_competitions', { q, max_rows: 3 }),
    supabase.rpc('search_users', { q, max_rows: 3 }),
    supabase.rpc('search_players', { q, slug_q: slugQ, max_rows: 4 }),
  ])

  // These RPCs only exist after scripts/migrate-search-trgm.sql runs — log
  // so a missing migration shows up in server logs instead of silently
  // returning empty results forever.
  for (const [name, res] of [
    ['search_teams', teamsRes], ['search_competitions', compsRes],
    ['search_users', usersRes], ['search_players', playersRes],
  ] as const) {
    if (res.error) console.error(`[search-suggest] ${name} RPC failed:`, res.error.message)
  }

  const teams = teamsRes.data ?? []
  const players = (playersRes.data ?? []).map((p: { name: string; slug: string; team_name: string | null; team_logo_url: string | null }) => ({
    name: p.name,
    slug: p.slug,
    current_team: p.team_name ? { name: p.team_name, logo_url: p.team_logo_url } : null,
  }))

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
    players,
    matches,
  })
}
