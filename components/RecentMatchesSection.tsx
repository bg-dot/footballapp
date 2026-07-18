import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { teamJoins } from '@/lib/match-select'
import Link from '@/components/LocaleLink'
import type { Locale } from '@/lib/i18n/config'
import MatchRow from './MatchRow'

interface RecentMatch {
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

async function getRecentMatches(): Promise<RecentMatch[]> {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('matches')
    .select(`
      id, home_score, away_score, kickoff_at, round,
      ${teamJoins()},
      season:seasons(competition:competitions(name, slug))
    `)
    .eq('status', 'finished')
    .order('kickoff_at', { ascending: false })
    .limit(10)

  if (error) {
    console.error('Recent matches fetch error:', error.message)
    return []
  }
  return (data ?? []) as unknown as RecentMatch[]
}


export default async function RecentMatchesSection({
  locale,
  t,
}: {
  locale: Locale
  t: { heading: string; viewAll: string }
}) {
  const matches = await getRecentMatches()
  if (!matches.length) return null

  return (
    <section style={{
      position: 'relative',
      padding: '28px 0',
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
            {t.heading}
          </span>
          <Link href="/matches" style={{ fontSize: '12px', color: '#c8782a' }}>
            {t.viewAll} →
          </Link>
        </div>

        <div>
          {matches.map((match) => (
            <MatchRow key={match.id} match={{ ...match, status: 'finished' }} locale={locale} />
          ))}
        </div>
      </div>
    </section>
  )
}
