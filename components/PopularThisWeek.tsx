import { unstable_cache } from 'next/cache'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { getMatchStats } from '@/lib/match-stats'
import { teamJoins } from '@/lib/match-select'
import MatchPosterCard from './MatchPosterCard'
import type { MatchRowData } from './MatchRow'
import type { Locale } from '@/lib/i18n/config'

const STRIP_SIZE = 6

const getPopularMatches = unstable_cache(async (): Promise<MatchRowData[]> => {
  const supabase = createSupabaseAdminClient()
  const { data: ranked, error: rankError } = await supabase
    .rpc('get_popular_real_match_ids', { p_limit: STRIP_SIZE, p_days: 7 })
  if (rankError) {
    console.error('[popular-this-week] ranking query failed:', rankError.message)
    return []
  }
  const ids = (ranked ?? []).map((row: { match_id: string }) => row.match_id)
  if (ids.length === 0) return []
  const { data, error } = await supabase
    .from('matches')
    .select(`
      id, home_score, away_score, kickoff_at, status,
      ${teamJoins()},
      season:seasons(competition:competitions(name, slug))
    `)
    .in('id', ids)
  if (error) {
    console.error('[popular-this-week] match query failed:', error.message)
    return []
  }
  const matches = (data ?? []) as unknown as MatchRowData[]
  const byId = new Map<string, MatchRowData>(matches.map(match => [match.id, match]))
  return ids.map((id: string) => byId.get(id)).filter((match: MatchRowData | undefined): match is MatchRowData => Boolean(match))
}, ['popular-real-matches'], { revalidate: 300 })

export default async function PopularThisWeek({ locale, t }: {
  locale: Locale
  t: { heading: string; sub: string }
}) {
  const matches = await getPopularMatches()
  if (matches.length === 0) return null
  const stats = await getMatchStats(matches.map(match => match.id))
  return (
    <section style={{ padding: '28px 0', background: 'var(--bg)' }}>
      <div className="container">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '16px' }}>
          <h2 className="font-display" style={{ fontSize: '15px', fontWeight: 700, color: '#eee8dc', margin: 0 }}>{t.heading}</h2>
          <span style={{ fontSize: '12px', color: 'var(--text2)' }}>{t.sub}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '14px' }}>
          {matches.map(match => <MatchPosterCard key={match.id} match={match} stats={stats[match.id]} locale={locale} />)}
        </div>
      </div>
    </section>
  )
}
