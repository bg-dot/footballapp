import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { getMatchStats } from '@/lib/match-stats'
import { unstable_cache } from 'next/cache'
import PosterStatsOverlay from './PosterStatsOverlay'
import Image from 'next/image'
import Link from 'next/link'

type Featured = {
  key: string
  competition: string
  home: string
  away: string
  homeSearch: string   // substring to match against DB team name
  awaySearch: string
  score: string
  date: string
  dateFrom: string
  dateTo: string
  venue: string
  photo: string
}

const FEATURED: Featured[] = [
  {
    key: 'arg-fra-2022',
    competition: 'FIFA World Cup Final',
    home: 'Argentina', away: 'France',
    homeSearch: 'argentina', awaySearch: 'france',
    score: '3–3 (4–2 pen)',
    date: 'December 18, 2022',
    dateFrom: '2022-12-17', dateTo: '2022-12-19',
    venue: 'Lusail Stadium',
    photo: '/stadiums/worldcup.jpg',
  },
  {
    key: 'rma-bay-2024',
    competition: 'Champions League Semi-Final',
    home: 'Real Madrid', away: 'Bayern Munich',
    homeSearch: 'real madrid', awaySearch: 'bayern',
    score: '2–1',
    date: 'May 8, 2024',
    dateFrom: '2024-05-07', dateTo: '2024-05-09',
    venue: 'Santiago Bernabéu',
    photo: '/stadiums/realmadrid.jpg',
  },
  {
    key: 'mci-int-2023',
    competition: 'Champions League Final',
    home: 'Manchester City', away: 'Inter Milan',
    homeSearch: 'manchester', awaySearch: 'inter',
    score: '1–0',
    date: 'June 10, 2023',
    dateFrom: '2023-06-09', dateTo: '2023-06-11',
    venue: 'Atatürk Olympic Stadium',
    photo: '/stadiums/mancity.jpg',
  },
  {
    key: 'rma-bvb-2024',
    competition: 'Champions League Final',
    home: 'Real Madrid', away: 'Borussia Dortmund',
    homeSearch: 'real madrid', awaySearch: 'dortmund',
    score: '2–0',
    date: 'June 1, 2024',
    dateFrom: '2024-05-31', dateTo: '2024-06-02',
    venue: 'Wembley Stadium',
    photo: '/stadiums/dortmund.jpg',
  },
  {
    key: 'psg-bay-2026',
    competition: 'UEFA Champions League',
    home: 'Paris Saint-Germain', away: 'Bayern Munich',
    homeSearch: 'paris', awaySearch: 'bayern',
    score: '5–4',
    date: 'April 2026',
    dateFrom: '2026-04-01', dateTo: '2026-04-30',
    venue: 'Parc des Princes',
    photo: '/stadiums/psgstadium.jpg',
  },
  {
    key: 'int-bar-2025',
    competition: 'Champions League Semi-Final',
    home: 'Inter Milan', away: 'Barcelona',
    homeSearch: 'inter', awaySearch: 'barcelona',
    score: '4–3',
    date: 'May 6, 2025',
    dateFrom: '2025-05-05', dateTo: '2025-05-07',
    venue: 'San Siro',
    photo: '/stadiums/interatmosphere.jpg',
  },
]

async function findMatchId(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  f: Featured
): Promise<string | null> {
  const { data } = await supabase
    .from('matches')
    .select(`
      id,
      home_team:teams!matches_home_team_id_fkey(name),
      away_team:teams!matches_away_team_id_fkey(name)
    `)
    .gte('kickoff_at', `${f.dateFrom}T00:00:00`)
    .lte('kickoff_at', `${f.dateTo}T23:59:59`)

  if (!data) return null

  const match = (data as any[]).find(m => {
    const home = (m.home_team?.name ?? '').toLowerCase()
    const away = (m.away_team?.name ?? '').toLowerCase()
    return (
      (home.includes(f.homeSearch) && away.includes(f.awaySearch)) ||
      (home.includes(f.awaySearch) && away.includes(f.homeSearch))
    )
  })

  return match?.id ?? null
}

// The FEATURED list is a hardcoded constant, so match-id resolution is
// immutable — yet it previously ran 6 date-range scans on every render
// (per-request on /matches, which is dynamic). Cache the ids for a day and
// the stats for 5 minutes.
const getFeaturedIds = unstable_cache(
  async () => {
    const supabase = createSupabaseAdminClient()
    return Promise.all(FEATURED.map(f => findMatchId(supabase, f)))
  },
  ['featured-match-ids'],
  { revalidate: 86400 }
)

const getFeaturedStats = unstable_cache(
  async (ids: string[]) => getMatchStats(ids),
  ['featured-match-stats'],
  { revalidate: 300 }
)

export default async function FeaturedMatches() {
  const ids = await getFeaturedIds()
  const stats = await getFeaturedStats(ids.filter((id): id is string => !!id))

  return (
    <div style={{ marginBottom: '40px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '24px' }}>
        <span style={{ fontFamily: 'Georgia, serif', fontSize: '15px', fontWeight: 700, color: '#eee8dc' }}>
          Iconic Matches
        </span>
        <span style={{ fontSize: '12px', color: 'var(--text2)' }}>unforgettable moments</span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '14px' }}>
        {FEATURED.map((f, i) => {
          const dbId = ids[i]
          const cardStats = dbId ? stats[dbId] : undefined
          const card = (
            <div className="featured-card">
              <div style={{ position: 'relative', height: '220px', overflow: 'hidden' }}>
                <Image
                  src={f.photo}
                  alt={`${f.home} vs ${f.away}`}
                  fill
                  sizes="(max-width: 900px) 100vw, 33vw"
                  style={{ objectFit: 'cover' }}
                />
                <div style={{
                  position: 'absolute', inset: 0,
                  background: 'linear-gradient(to bottom, rgba(0,0,0,0.1) 40%, #181c1c 100%)',
                }} />
                {cardStats && (cardStats.watchers > 0 || cardStats.likes > 0) && (
                  <PosterStatsOverlay stats={cardStats} />
                )}
              </div>
              <div style={{ padding: '14px 16px 18px' }}>
                <div style={{
                  fontSize: '11px', fontWeight: 700,
                  letterSpacing: '0.08em', textTransform: 'uppercase',
                  color: '#4fbfbf', marginBottom: '8px',
                }}>
                  {f.competition}
                </div>
                <div style={{
                  fontFamily: 'Georgia, serif', fontSize: '18px',
                  fontWeight: 700, color: '#eee8dc',
                  lineHeight: 1.25,
                  minHeight: '45px',
                  marginBottom: '8px',
                }}>
                  {f.home} vs {f.away}
                </div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#bbb', marginBottom: '10px' }}>
                  {f.score}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text2)', marginBottom: '2px' }}>{f.date}</div>
                <div style={{ fontSize: '11px', color: 'var(--text3)' }}>{f.venue}</div>
              </div>
            </div>
          )

          return dbId ? (
            <Link key={f.key} href={`/match/${dbId}`} style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}>
              {card}
            </Link>
          ) : (
            <div key={f.key}>{card}</div>
          )
        })}
      </div>
    </div>
  )
}
