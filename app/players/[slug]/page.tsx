import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import PlayerRating from '@/components/PlayerRating'

async function getPlayer(slug: string) {
  const supabase = createSupabaseAdminClient()

  const { data: player } = await supabase
    .from('players')
    .select(`
      id, name, slug, position, appearances, goals, own_goals, yellow_cards, red_cards,
      first_seen_at, last_seen_at,
      current_team:teams(name, logo_url)
    `)
    .eq('slug', slug)
    .single()

  if (!player) return null

  const [appearancesRes, ratingRes] = await Promise.all([
    supabase
      .from('player_appearances')
      .select(`
        match_id, position, jersey_number, started, goals, own_goals, yellow_card, red_card,
        sub_in_minute, sub_out_minute,
        match:matches(
          id, home_score, away_score, status, kickoff_at,
          home_team:teams!matches_home_team_id_fkey(name),
          away_team:teams!matches_away_team_id_fkey(name),
          season:seasons(competition:competitions(name, slug))
        )
      `)
      .eq('player_id', player.id)
      .limit(100),
    supabase
      .from('player_rating_summary')
      .select('avg_rating, total_ratings')
      .eq('player_id', player.id)
      .maybeSingle(),
  ])

  const appearances = (appearancesRes.data ?? [])
    .filter((a: any) => a.match)
    .sort((a: any, b: any) => new Date(b.match.kickoff_at).getTime() - new Date(a.match.kickoff_at).getTime())
    .slice(0, 20)

  return {
    player,
    appearances,
    ratingSummary: ratingRes.data,
  }
}

async function getUserRating(playerId: string) {
  try {
    const supabase = await createSupabaseServerClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return { isLoggedIn: false, rating: null }

    const { data } = await supabase
      .from('user_player_ratings')
      .select('rating')
      .eq('user_id', session.user.id)
      .eq('player_id', playerId)
      .maybeSingle()

    return { isLoggedIn: true, rating: data?.rating ?? null }
  } catch {
    return { isLoggedIn: false, rating: null }
  }
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

const POSITION_NAMES: Record<string, string> = {
  G: 'Goalkeeper', D: 'Defender', M: 'Midfielder', F: 'Forward',
}

export default async function PlayerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const data = await getPlayer(slug)
  if (!data) notFound()

  const { player, appearances, ratingSummary } = data
  const { isLoggedIn, rating } = await getUserRating(player.id)
  const team = player.current_team as unknown as { name: string; logo_url: string | null } | null

  return (
    <div className="container" style={{ padding: '40px 20px', maxWidth: '720px' }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '8px' }}>
        <div style={{
          width: '56px', height: '56px', borderRadius: '50%', background: '#2a2a2a',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '22px', fontWeight: 700, color: '#8a8278', flexShrink: 0,
        }}>
          {player.name[0]?.toUpperCase()}
        </div>
        <div>
          <h1 style={{
            fontFamily: 'Georgia, serif', fontSize: '26px', fontWeight: 700,
            color: '#eee8dc', marginBottom: '4px',
          }}>
            {player.name}
          </h1>
          <div style={{ fontSize: '13px', color: '#8a8278', display: 'flex', alignItems: 'center', gap: '8px' }}>
            {player.position && <span>{POSITION_NAMES[player.position] ?? player.position}</span>}
            {team && (
              <>
                {player.position && <span style={{ color: '#3a3a3a' }}>·</span>}
                {team.logo_url && (
                  <img src={team.logo_url} alt="" style={{ width: 16, height: 16, objectFit: 'contain' }} />
                )}
                <span>{team.name}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Stats row */}
      <div style={{
        display: 'flex', gap: '24px', margin: '24px 0 32px',
        padding: '16px 20px', background: '#161616', border: '1px solid #242424', borderRadius: '8px',
      }}>
        {[
          { label: 'Appearances', value: player.appearances },
          { label: 'Goals', value: player.goals },
          { label: 'Yellow cards', value: player.yellow_cards },
          { label: 'Red cards', value: player.red_cards },
        ].map(s => (
          <div key={s.label}>
            <div style={{ fontFamily: 'Georgia, serif', fontSize: '22px', fontWeight: 700, color: '#eee8dc' }}>
              {s.value}
            </div>
            <div style={{ fontSize: '11px', color: '#6a645c', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: '2px' }}>
              {s.label}
            </div>
          </div>
        ))}
      </div>

      <PlayerRating
        playerId={player.id}
        isLoggedIn={isLoggedIn}
        initialRating={rating}
        avgRating={ratingSummary?.avg_rating ?? null}
        totalRatings={ratingSummary?.total_ratings ?? 0}
      />

      {/* Match history */}
      <h2 style={{
        fontFamily: 'Georgia, serif', fontSize: '16px', fontWeight: 700,
        color: '#eee8dc', marginBottom: '12px',
      }}>
        Recent matches
      </h2>

      {appearances.length === 0 && (
        <div style={{ fontSize: '13px', color: '#525050', fontStyle: 'italic' }}>
          No match history found for this player.
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
        {(appearances as any[]).map(a => {
          const m = a.match
          if (!m) return null
          const isFinished = m.status === 'finished'
          const isLive = m.status === 'live' || m.status === 'halftime'
          return (
            <Link key={m.id} href={`/match/${m.id}`} style={{ textDecoration: 'none' }}>
              <div className="search-row">
                <div style={{ fontSize: '11px', color: '#525050', lineHeight: 1.4 }}>
                  <div>{m.season?.competition?.name}</div>
                  <div>{formatDate(m.kickoff_at)}</div>
                </div>
                <div style={{ fontSize: '14px', color: '#ddd8cc', fontWeight: 500, textAlign: 'right' }}>
                  {m.home_team?.name}
                </div>
                <div style={{ textAlign: 'center' }}>
                  {isFinished || isLive ? (
                    <span style={{
                      fontFamily: 'Georgia, serif', fontSize: '15px', fontWeight: 700,
                      color: isLive ? '#d06858' : '#eee8dc',
                    }}>
                      {m.home_score} – {m.away_score}
                    </span>
                  ) : (
                    <span style={{ fontSize: '12px', color: '#525050' }}>vs</span>
                  )}
                </div>
                <div style={{ fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>
                  {m.away_team?.name}
                </div>
              </div>
              <div style={{ fontSize: '11px', color: '#6a645c', padding: '0 0 6px 2px' }}>
                {a.started ? 'Started' : 'Substitute'}
                {a.goals > 0 && ` · ⚽ ${a.goals}`}
                {a.yellow_card && ' · 🟨'}
                {a.red_card && ' · 🟥'}
              </div>
            </Link>
          )
        })}
      </div>

    </div>
  )
}
