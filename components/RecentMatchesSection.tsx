import { createSupabaseAdminClient } from '@/lib/supabase-server'
import Link from 'next/link'

interface MatchRow {
  id: string
  home_score: number | null
  away_score: number | null
  kickoff_at: string
  round: string | null
  home_team: { name: string } | null
  away_team: { name: string } | null
  season: {
    competition: { name: string; slug: string } | null
  } | null
}

async function getRecentMatches(): Promise<MatchRow[]> {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('matches')
    .select(`
      id, home_score, away_score, kickoff_at, round,
      home_team:teams!matches_home_team_id_fkey(name),
      away_team:teams!matches_away_team_id_fkey(name),
      season:seasons(competition:competitions(name, slug))
    `)
    .eq('status', 'finished')
    .order('kickoff_at', { ascending: false })
    .limit(10)

  if (error) {
    console.error('Recent matches fetch error:', error.message)
    return []
  }
  return (data ?? []) as unknown as MatchRow[]
}


export default async function RecentMatchesSection() {
  const matches = await getRecentMatches()
  if (!matches.length) return null

  return (
    <section style={{
      position: 'relative',
      padding: '48px 0',
      background: 'radial-gradient(ellipse 70% 60% at 85% 0%, rgba(200,120,42,0.10), transparent 65%), linear-gradient(180deg, #1d1d1d 0%, #1a1a1a 100%)',
      borderTop: '1px solid #2a2a2a',
      borderBottom: '1px solid #2a2a2a',
      overflow: 'hidden',
    }}>
      <div className="container" style={{ position: 'relative' }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '24px',
          paddingBottom: '12px',
          borderBottom: '1px solid #2e2e2e',
        }}>
          <span style={{ fontFamily: 'Georgia, serif', fontSize: '15px', fontWeight: 700, color: '#eee8dc' }}>
            Recent Matches
          </span>
          <Link href="/matches" style={{ fontSize: '12px', color: '#c8782a' }}>
            View all →
          </Link>
        </div>

        <div>
          {matches.map((match) => (
            <Link key={match.id} href={`/match/${match.id}`} style={{ display: 'block', textDecoration: 'none' }}>
              <div className="match-row">
                <div style={{ textAlign: 'right', fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>
                  {match.home_team?.name ?? '—'}
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{
                    fontFamily: 'Georgia, serif',
                    fontSize: '15px',
                    fontWeight: 700,
                    color: '#eee8dc',
                    letterSpacing: '0.04em',
                  }}>
                    {match.home_score} – {match.away_score}
                  </div>
                  <div style={{ fontSize: '10px', color: '#525050', marginTop: '1px' }}>
                    {match.season?.competition?.name ?? ''}
                  </div>
                </div>
                <div style={{ fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>
                  {match.away_team?.name ?? '—'}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
