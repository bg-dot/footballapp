import { createSupabaseAdminClient } from '@/lib/supabase-server'
import Link from 'next/link'
import { unstable_cache } from 'next/cache'

// League list + per-league match counts change rarely; cache for 5 minutes so
// the N count queries below don't run on every page view
const getLeagues = unstable_cache(fetchLeagues, ['leagues-overview'], { revalidate: 300 })

async function fetchLeagues() {
  const supabase = createSupabaseAdminClient()

  const { data: competitions } = await supabase
    .from('competitions')
    .select('id, name, slug, country, logo_url')
    .order('name')

  if (!competitions) return []

  const { data: seasonRows } = await supabase
    .from('seasons')
    .select('id, competition_id')

  const seasonIdsByComp: Record<string, string[]> = {}
  for (const s of seasonRows ?? []) {
    if (!seasonIdsByComp[s.competition_id]) seasonIdsByComp[s.competition_id] = []
    seasonIdsByComp[s.competition_id].push(s.id)
  }

  const counts: Record<string, number> = {}
  for (const [compId, seasonIds] of Object.entries(seasonIdsByComp)) {
    if (seasonIds.length === 0) continue
    const { count } = await supabase
      .from('matches')
      .select('id', { count: 'exact', head: true })
      .in('season_id', seasonIds)
    counts[compId] = count ?? 0
  }

  return competitions.map(c => ({ ...c, match_count: counts[c.id] ?? 0 }))
}

const DISPLAY_ORDER = [
  'premier-league',
  'la-liga',
  'bundesliga',
  'serie-a',
  'ligue-1',
  'champions-league',
  'europa-league',
  'conference-league',
  'super-lig',
  'eredivisie',
  'liga-portugal',
  'championship',
  'belgium-pro-league',
  'brasileirao',
  'saudi-pro-league',
  'world-cup',
]

const LOCAL_LOGOS: Record<string, string> = {
  'premier-league':    '/logos/premier-league.png',
  'la-liga':           '/logos/la-liga.png',
  'bundesliga':        '/logos/bundesliga.png',
  'serie-a':           '/logos/serie-a.png',
  'ligue-1':           '/logos/ligue-1.png',
  'champions-league':  '/logos/champions-league.png',
  'europa-league':     '/logos/europa-league.png',
  'conference-league': '/logos/conference-league.png',
  'super-lig':         '/logos/super-lig.png',
  'eredivisie':        '/logos/eredivisie.png',
  'liga-portugal':     '/logos/liga-portugal.jpg',
  'championship':      '/logos/EFL_Championship.png',
  'belgium-pro-league': '/logos/belgianleague.png',
  'brasileirao':       '/logos/brezilyalog.svg',
  'saudi-pro-league':  '/logos/saudilog.webp',
  'world-cup':         '/logos/world-cup.png',
}

const LEAGUE_BG: Record<string, string> = {
  'premier-league':    'linear-gradient(135deg, #f4e04d 0%, #ffd700 100%)',
  'la-liga':           'linear-gradient(135deg, #ffccaa 0%, #ffe0cc 100%)',
  'bundesliga':        'linear-gradient(135deg, #d20515 0%, #ff0a1a 100%)',
  'serie-a':           'linear-gradient(135deg, #024494 0%, #0066cc 100%)',
  'ligue-1':           'linear-gradient(135deg, #dae025 0%, #f0ff4d 100%)',
  'champions-league':  'linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%)',
  'europa-league':     'linear-gradient(135deg, #f0f0f0 0%, #ffffff 100%)',
  'conference-league': 'linear-gradient(135deg, #006633 0%, #00994d 100%)',
  'super-lig':         'linear-gradient(135deg, #e30613 0%, #ff1a26 100%)',
  'eredivisie':        'linear-gradient(135deg, #ff6600 0%, #ff8533 100%)',
  'liga-portugal':     'linear-gradient(135deg, #f0f0f0 0%, #ffffff 100%)',
  'championship':      'linear-gradient(135deg, #f0f0f0 0%, #ffffff 100%)',
  'belgium-pro-league': '#14092d',
  'brasileirao':       'linear-gradient(135deg, #f0f0f0 0%, #ffffff 100%)',
  'saudi-pro-league':  'linear-gradient(135deg, #f0f0f0 0%, #ffffff 100%)',
  'world-cup':         'linear-gradient(135deg, #326295 0%, #4682b4 100%)',
}

export default async function LeaguesPage() {
  const leagues = await getLeagues()

  const sorted = [...leagues].sort((a, b) => {
    const ai = DISPLAY_ORDER.indexOf(a.slug)
    const bi = DISPLAY_ORDER.indexOf(b.slug)
    if (ai === -1 && bi === -1) return a.name.localeCompare(b.name)
    if (ai === -1) return 1
    if (bi === -1) return -1
    return ai - bi
  })

  return (
    <div className="container" style={{ padding: '48px 20px' }}>
      <div style={{ marginBottom: '36px' }}>
        <h1 style={{
          fontFamily: 'Georgia, serif',
          fontSize: '28px',
          fontWeight: 700,
          color: '#eee8dc',
          marginBottom: '8px',
        }}>
          Leagues & Competitions
        </h1>
        <p style={{ fontSize: '14px', color: '#8a8278' }}>
          Browse matches by competition
        </p>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
        gap: '16px',
      }}>
        {sorted.map(league => {
          const logoSrc = LOCAL_LOGOS[league.slug] || league.logo_url
          const bg = LEAGUE_BG[league.slug] ?? '#2a2a2a'
          return (
            <Link
              key={league.id}
              href={`/leagues/${league.slug}`}
              style={{ textDecoration: 'none' }}
            >
              <div className="league-card" style={{ padding: 0, gap: 0 }}>
                {/* Coloured logo area */}
                <div style={{
                  background: bg,
                  borderRadius: '5px 5px 0 0',
                  padding: '20px',
                  height: '90px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                  {logoSrc ? (
                    <img
                      src={logoSrc}
                      alt={league.name}
                      style={{ maxHeight: '52px', maxWidth: '100%', objectFit: 'contain', filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.25))' }}
                    />
                  ) : (
                    <span style={{ fontSize: '32px' }}>⚽</span>
                  )}
                </div>

                {/* Text info */}
                <div style={{ padding: '12px 14px' }}>
                  <div style={{
                    fontFamily: 'Georgia, serif',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: '#eee8dc',
                    marginBottom: '3px',
                    lineHeight: 1.3,
                  }}>
                    {league.name}
                  </div>
                  {league.country && (
                    <div style={{ fontSize: '11px', color: '#525050', marginBottom: '3px' }}>
                      {league.country}
                    </div>
                  )}
                  <div style={{ fontSize: '11px', color: '#8a8278' }}>
                    {league.match_count.toLocaleString()} {league.match_count === 1 ? 'match' : 'matches'}
                  </div>
                </div>
              </div>
            </Link>
          )
        })}

        {sorted.length === 0 && (
          <div style={{ color: '#525050', fontSize: '14px', fontStyle: 'italic', gridColumn: '1 / -1' }}>
            No competitions found.
          </div>
        )}
      </div>
    </div>
  )
}
