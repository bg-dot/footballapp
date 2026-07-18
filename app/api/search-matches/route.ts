import { NextResponse } from 'next/server'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { rateLimit, clientIp, tooManyRequests } from '@/lib/rate-limit'
import { parseVsQuery, getTeamIds } from '@/lib/search'
import { teamJoins, SEASON_YEAR_COMPETITION } from '@/lib/match-select'

const MAX_QUERY_LENGTH = 60

export async function GET(request: Request) {
  // Unauthenticated endpoint — limit per IP so bots can't farm DB queries
  if (!(await rateLimit(`search:${clientIp(request)}`, 30, 60_000))) {
    return tooManyRequests()
  }

  const { searchParams } = new URL(request.url)
  const q = searchParams.get('q')?.trim().slice(0, MAX_QUERY_LENGTH)

  if (!q || q.length < 2) {
    return NextResponse.json({ matches: [] })
  }

  const supabase = createSupabaseAdminClient()

  type MatchHit = {
    id: string
    home_score: number | null
    away_score: number | null
    status: string
    kickoff_at: string
    round: string | null
    home_team: { name: string } | null
    away_team: { name: string } | null
    season: { year: string | null; competition: { name: string; slug: string } | null } | null
  }

  // Composed via ${} from lib/match-select, so it's typed as `string` (not a
  // literal) — supabase-js's select() can no longer statically parse the
  // column shape, hence the explicit MatchHit cast on both queries below.
  const selectClause = `
    id, home_score, away_score, status, kickoff_at, round,
    ${teamJoins()},
    ${SEASON_YEAR_COMPETITION}
  `

  const vsQuery = parseVsQuery(q)

  if (vsQuery) {
    const { teamA: rawA, teamB: rawB } = vsQuery
    const [idsA, idsB] = await Promise.all([
      getTeamIds(supabase, rawA),
      getTeamIds(supabase, rawB),
    ])

    if (idsA.length === 0 || idsB.length === 0) {
      return NextResponse.json({ matches: [] })
    }

    // Run both directions in parallel: A-home vs B-away, and B-home vs A-away
    const [dir1, dir2] = await Promise.all([
      supabase
        .from('matches')
        .select(selectClause)
        .in('home_team_id', idsA)
        .in('away_team_id', idsB)
        .order('kickoff_at', { ascending: false })
        .limit(25),
      supabase
        .from('matches')
        .select(selectClause)
        .in('home_team_id', idsB)
        .in('away_team_id', idsA)
        .order('kickoff_at', { ascending: false })
        .limit(25),
    ])

    const combined = [...(dir1.data ?? []), ...(dir2.data ?? [])] as unknown as MatchHit[]
    combined.sort((a, b) => new Date(b.kickoff_at).getTime() - new Date(a.kickoff_at).getTime())

    return NextResponse.json({ matches: combined.slice(0, 30), vsMode: true })
  }

  // Single-team search
  const teamIds = await getTeamIds(supabase, q)
  if (teamIds.length === 0) return NextResponse.json({ matches: [] })

  const { data: matches } = await supabase
    .from('matches')
    .select(selectClause)
    .or(`home_team_id.in.(${teamIds.join(',')}),away_team_id.in.(${teamIds.join(',')})`)
    .order('kickoff_at', { ascending: false })
    .limit(30)

  return NextResponse.json({ matches: matches ?? [] })
}
