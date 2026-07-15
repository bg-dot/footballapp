import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import { playerSearchOrFilter } from '@/lib/slugify'
import Link from 'next/link'

type PlayerRow = {
  id: string
  name: string
  slug: string
  position: string | null
  nationality: string | null
  appearances: number
  goals: number
  bsd_rating: number | null
  market_value_eur: number | null
  current_team: { name: string; logo_url: string | null } | null
}

const PLAYER_SELECT = `
  id, name, slug, position, nationality, appearances, goals, bsd_rating, market_value_eur,
  current_team:teams(name, logo_url)
`

async function getPlayers(q: string): Promise<PlayerRow[]> {
  const supabase = createSupabaseAdminClient()
  let query = supabase
    .from('players')
    .select(PLAYER_SELECT)
  const orFilter = q ? playerSearchOrFilter(q) : null
  if (orFilter) {
    query = query
      .or(orFilter)
      .order('appearances', { ascending: false })
      .limit(50)
  } else {
    query = query.order('appearances', { ascending: false }).limit(50)
  }
  const { data } = await query
  return (data as unknown as PlayerRow[]) ?? []
}

function formatValue(eur: number | null) {
  if (!eur) return null
  if (eur >= 1_000_000) return `€${(eur / 1_000_000).toFixed(eur >= 10_000_000 ? 0 : 1)}M`
  if (eur >= 1_000) return `€${Math.round(eur / 1_000)}K`
  return `€${eur}`
}

const POSITION_LABELS: Record<string, string> = {
  G: 'Goalkeeper', D: 'Defender', M: 'Midfielder', F: 'Forward',
}

export default async function PlayersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ q?: string }>
}) {
  const { locale: rawLocale } = await params
  const dict = await getDictionary(hasLocale(rawLocale) ? rawLocale : defaultLocale)
  const { q } = await searchParams
  const query = q?.trim() ?? ''
  const players = await getPlayers(query)

  return (
    <div className="container" style={{ padding: '40px 20px' }}>

      <div style={{ marginBottom: '24px' }}>
        <h1 style={{
          fontFamily: 'Georgia, serif',
          fontSize: '24px',
          fontWeight: 700,
          color: '#eee8dc',
          marginBottom: '6px',
        }}>
          {dict.pages.players.title}
        </h1>
        <p style={{ fontSize: '13px', color: '#525050' }}>
          {query
            ? `${players.length} player${players.length === 1 ? '' : 's'} matching "${query}"`
            : 'The most-featured players across all tracked competitions.'}
        </p>
      </div>

      {/* Name filter */}
      <form action="/players" method="get" style={{ marginBottom: '28px' }}>
        <input
          type="text"
          name="q"
          defaultValue={query}
          placeholder="Filter players by name…"
          style={{
            width: '100%',
            maxWidth: '420px',
            padding: '10px 14px',
            fontSize: '14px',
            background: '#1a1a1a',
            border: '1px solid #2e2e2e',
            borderRadius: '6px',
            color: '#ddd8cc',
            outline: 'none',
          }}
        />
      </form>

      {players.length === 0 && (
        <div style={{ fontSize: '14px', color: '#525050', fontStyle: 'italic' }}>
          No players found{query ? ` for "${query}"` : ''}.
        </div>
      )}

      {players.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          {players.map((p) => {
            const value = formatValue(p.market_value_eur)
            return (
              <Link key={p.id} href={`/players/${p.slug}`} style={{ textDecoration: 'none' }}>
                <div className="search-row" style={{
                  display: 'grid',
                  gridTemplateColumns: '28px 1fr auto auto',
                  alignItems: 'center',
                  gap: '14px',
                }}>
                  {p.current_team?.logo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.current_team.logo_url} alt="" style={{ width: 24, height: 24, objectFit: 'contain' }} />
                  ) : (
                    <div style={{ width: 24, height: 24, borderRadius: '50%', background: '#242424' }} />
                  )}
                  <div>
                    <div style={{ fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>{p.name}</div>
                    <div style={{ fontSize: '11px', color: '#525050' }}>
                      {[
                        p.current_team?.name,
                        p.position ? POSITION_LABELS[p.position] ?? p.position : null,
                        p.nationality,
                      ].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div style={{ fontSize: '12px', color: '#8a8278', textAlign: 'right' }}>
                    <div>{p.appearances} apps · {p.goals} goals</div>
                    {value && <div style={{ color: '#525050' }}>{value}</div>}
                  </div>
                  <div style={{
                    fontFamily: 'Georgia, serif',
                    fontSize: '15px',
                    fontWeight: 700,
                    color: p.bsd_rating ? '#c8946a' : '#3a3a3a',
                    minWidth: '34px',
                    textAlign: 'right',
                  }}>
                    {p.bsd_rating ? Number(p.bsd_rating).toFixed(1) : '—'}
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      )}

    </div>
  )
}
