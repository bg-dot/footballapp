import { ImageResponse } from 'next/og'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'

export const alt = 'Match card on 90X'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// Dynamic OG card for match pages — the visual that appears when a match
// link is shared on WhatsApp/X/Reddit. Follows the MatchTicket palette.

type TeamSide = { name: string; logo_url: string | null }

async function getMatchForCard(id: string) {
  const supabase = createSupabaseAdminClient()
  const { data } = await supabase
    .from('matches')
    .select(`
      id, status, kickoff_at, home_score, away_score,
      home_team:teams!matches_home_team_id_fkey(name, logo_url),
      away_team:teams!matches_away_team_id_fkey(name, logo_url),
      season:seasons(year, competition:competitions(name))
    `)
    .eq('id', id)
    .single()
  return data as unknown as {
    status: string
    kickoff_at: string | null
    home_score: number | null
    away_score: number | null
    home_team: TeamSide | null
    away_team: TeamSide | null
    season: { competition: { name: string } | null } | null
  } | null
}

function Crest({ team }: { team: TeamSide | null }) {
  if (team?.logo_url) {
    return <img src={team.logo_url} width={140} height={140} alt="" />
  }
  return (
    <div
      style={{
        width: 140,
        height: 140,
        borderRadius: 70,
        background: '#2a2f36',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 64,
        color: '#8a8278',
      }}
    >
      {team?.name?.[0]?.toUpperCase() ?? '?'}
    </div>
  )
}

export default async function Image({ params }: { params: Promise<{ id: string; locale: string }> }) {
  const { id, locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  let match = null
  try {
    match = await getMatchForCard(id)
  } catch { /* fall through to generic card */ }

  const home = match?.home_team ?? null
  const away = match?.away_team ?? null
  const finished = match?.status === 'finished' && match.home_score !== null
  const centre = finished ? `${match!.home_score}–${match!.away_score}` : 'vs'
  const competition = match?.season?.competition?.name ?? ''
  const date = match?.kickoff_at
    ? new Date(match.kickoff_at).toLocaleDateString(locale === 'tr' ? 'tr-TR' : 'en-GB', {
        day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
      })
    : ''
  const homeFallback = locale === 'tr' ? 'Ev sahibi' : 'Home'
  const awayFallback = locale === 'tr' ? 'Deplasman' : 'Away'

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #14181c 0%, #1d242b 60%, #14181c 100%)',
          color: '#eee8dc',
          padding: 48,
        }}
      >
        {competition ? (
          <div style={{ display: 'flex', fontSize: 30, color: '#a09888', marginBottom: 36 }}>
            {competition}
          </div>
        ) : null}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 48,
            width: '100%',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              width: 360,
              gap: 20,
            }}
          >
            <Crest team={home} />
            <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, textAlign: 'center' }}>
              {home?.name ?? homeFallback}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              fontSize: finished ? 120 : 72,
              fontWeight: 700,
              color: finished ? '#eee8dc' : '#6a6460',
            }}
          >
            {centre}
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              width: 360,
              gap: 20,
            }}
          >
            <Crest team={away} />
            <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, textAlign: 'center' }}>
              {away?.name ?? awayFallback}
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
            marginTop: 48,
          }}
        >
          <div style={{ display: 'flex', fontSize: 26, color: '#6a6460' }}>{date}</div>
          <div style={{ display: 'flex', fontSize: 34, fontWeight: 700 }}>
            90<span style={{ color: '#e8112d' }}>X</span>
          </div>
        </div>
      </div>
    ),
    { ...size }
  )
}
