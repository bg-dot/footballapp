import { NextResponse } from 'next/server'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { rateLimit, clientIp, tooManyRequests } from '@/lib/rate-limit'

const MAX_QUERY_LENGTH = 60

async function getTeamIds(supabase: ReturnType<typeof import('@/lib/supabase-server').createSupabaseAdminClient>, name: string) {
  const { data } = await supabase
    .from('teams')
    .select('id')
    .ilike('name', `%${name}%`)
    .limit(20)
  return data?.map(t => t.id) ?? []
}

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

  // Detect "Team A vs Team B" pattern
  const vsMatch = q.match(/^(.+?)\s+vs\.?\s+(.+)$/i)

  if (vsMatch) {
    const [, rawA, rawB] = vsMatch
    const [idsA, idsB] = await Promise.all([
      getTeamIds(supabase, rawA.trim()),
      getTeamIds(supabase, rawB.trim()),
    ])

    if (idsA.length === 0 || idsB.length === 0) {
      return NextResponse.json({ matches: [] })
    }

    const selectClause = `
      id, home_score, away_score, status, kickoff_at, round,
      home_team:teams!matches_home_team_id_fkey(name),
      away_team:teams!matches_away_team_id_fkey(name),
      season:seasons(year, competition:competitions(name, slug))
    `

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

    const combined = [...(dir1.data ?? []), ...(dir2.data ?? [])]
    combined.sort((a, b) => new Date(b.kickoff_at).getTime() - new Date(a.kickoff_at).getTime())

    return NextResponse.json({ matches: combined.slice(0, 30), vsMode: true })
  }

  // Single-team search
  const teamIds = await getTeamIds(supabase, q)
  if (teamIds.length === 0) return NextResponse.json({ matches: [] })

  const { data: matches } = await supabase
    .from('matches')
    .select(`
      id, home_score, away_score, status, kickoff_at, round,
      home_team:teams!matches_home_team_id_fkey(name),
      away_team:teams!matches_away_team_id_fkey(name),
      season:seasons(year, competition:competitions(name, slug))
    `)
    .or(`home_team_id.in.(${teamIds.join(',')}),away_team_id.in.(${teamIds.join(',')})`)
    .order('kickoff_at', { ascending: false })
    .limit(30)

  return NextResponse.json({ matches: matches ?? [] })
}
