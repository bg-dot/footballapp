import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { getMatchStats } from '@/lib/match-stats'
import MatchPosterCard from './MatchPosterCard'
import type { MatchRowData } from './MatchRow'

// "Popular this week" — the matches the community actually watched, ranked
// by match_watch_summary.total_watchers (trigger-maintained; ordered via
// idx_watch_summary_total from scripts/migrate-perf.sql — the weekly variant
// still filters through the matches join). Social proof is the point: real
// activity numbers on the homepage, not editorial picks. Falls back to
// all-time most-watched while the community is small (an empty "popular"
// section reads worse than none — if there's still nothing, renders null).
const STRIP_SIZE = 6

type SummaryRow = {
  total_watchers: number
  match: MatchRowData | null
}

const MATCH_EMBED = `
  match:matches!inner(
    id, home_score, away_score, kickoff_at, status,
    home_team:teams!matches_home_team_id_fkey(name),
    away_team:teams!matches_away_team_id_fkey(name),
    season:seasons(competition:competitions(name, slug))
  )
`

async function getPopularMatches(): Promise<MatchRowData[]> {
  const supabase = createSupabaseAdminClient()
  const since = new Date(Date.now() - 7 * 86400_000).toISOString()

  const { data: weekRows, error } = await supabase
    .from('match_watch_summary')
    .select(`total_watchers, ${MATCH_EMBED}`)
    .gte('match.kickoff_at', since)
    .order('total_watchers', { ascending: false })
    .limit(STRIP_SIZE)

  if (error) {
    console.error('[popular-this-week] summary query failed:', error.message)
    return []
  }

  let rows = ((weekRows ?? []) as unknown as SummaryRow[]).filter(r => r.match)

  if (rows.length < 3) {
    const { data: allTimeRows } = await supabase
      .from('match_watch_summary')
      .select(`total_watchers, ${MATCH_EMBED}`)
      .order('total_watchers', { ascending: false })
      .limit(STRIP_SIZE)
    rows = ((allTimeRows ?? []) as unknown as SummaryRow[]).filter(r => r.match)
  }

  return rows.map(r => r.match!)
}

export default async function PopularThisWeek() {
  const matches = await getPopularMatches()
  if (matches.length === 0) return null

  const stats = await getMatchStats(matches.map(m => m.id))

  return (
    <section style={{ padding: '28px 0', background: 'var(--bg)' }}>
      <div className="container">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '16px' }}>
          <h2 className="font-display" style={{ fontSize: '15px', fontWeight: 700, color: '#eee8dc', margin: 0 }}>
            Popular this week
          </h2>
          <span style={{ fontSize: '12px', color: 'var(--text2)' }}>what the community is watching</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '14px' }}>
          {matches.map(match => (
            <MatchPosterCard key={match.id} match={match} stats={stats[match.id]} />
          ))}
        </div>
      </div>
    </section>
  )
}
