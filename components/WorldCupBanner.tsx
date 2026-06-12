import { createSupabaseAdminClient } from '@/lib/supabase-server'
import Link from 'next/link'

// Homepage strip shown while the World Cup is on: today's tournament
// matches with live scores, linking to the /world-cup hub. Renders
// nothing outside the tournament window (no matches within ±3 days).

const GOLD = '#c8a040'
const PASTELS = ['#f4a9a8', '#f7c873', '#f5e27a', '#8fd6a0', '#7ec8e3', '#b9a7f0', '#f2a0c8']

type BannerMatch = {
  id: string
  status: string
  kickoff_at: string
  home_score: number | null
  away_score: number | null
  home_team: { name: string; logo_url: string | null } | null
  away_team: { name: string; logo_url: string | null } | null
}

async function getBannerMatches(): Promise<BannerMatch[] | null> {
  const supabase = createSupabaseAdminClient()

  const { data: comp } = await supabase
    .from('competitions')
    .select('id')
    .eq('slug', 'world-cup')
    .single()
  if (!comp) return null

  const { data: seasons } = await supabase
    .from('seasons')
    .select('id')
    .eq('competition_id', comp.id)
    .order('year', { ascending: false })
    .limit(1)
  if (!seasons?.[0]) return null

  const now = Date.now()
  const from = new Date(now - 3 * 86400_000).toISOString()
  const to = new Date(now + 3 * 86400_000).toISOString()

  const { data: nearby } = await supabase
    .from('matches')
    .select(`
      id, status, kickoff_at, home_score, away_score,
      home_team:teams!matches_home_team_id_fkey(name, logo_url),
      away_team:teams!matches_away_team_id_fkey(name, logo_url)
    `)
    .eq('season_id', seasons[0].id)
    .gte('kickoff_at', from)
    .lte('kickoff_at', to)
    .order('kickoff_at', { ascending: true })
  if (!nearby || nearby.length === 0) return null

  // Prefer today's matches; fall back to the next ones in the window.
  const todayStr = new Date().toISOString().slice(0, 10)
  const todays = nearby.filter(m => m.kickoff_at.slice(0, 10) === todayStr)
  const pick = (todays.length > 0 ? todays : nearby.filter(m => new Date(m.kickoff_at).getTime() > now)).slice(0, 4)
  return (pick.length > 0 ? pick : nearby.slice(-4)) as unknown as BannerMatch[]
}

function Logo({ url }: { url: string | null | undefined }) {
  if (!url) return <span style={{ width: 16, height: 16, borderRadius: '50%', background: '#242424', display: 'inline-block', flexShrink: 0 }} />
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" style={{ width: 16, height: 16, objectFit: 'contain', flexShrink: 0 }} />
}

export default async function WorldCupBanner() {
  const matches = await getBannerMatches()
  if (!matches) return null

  return (
    <Link href="/world-cup" style={{ textDecoration: 'none', display: 'block' }}>
      <div style={{
        background: 'linear-gradient(120deg, #16202c 0%, #131312 60%, #1c1610 100%)',
        borderTop: '1px solid #2a2418',
      }}>
        <div className="container" style={{
          display: 'flex',
          alignItems: 'center',
          gap: '20px',
          padding: '12px 20px',
          overflowX: 'auto',
        }}>
          <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logos/world-cup.png" alt="" style={{ width: 30, height: 30, objectFit: 'contain' }} />
            <div>
              <div style={{
                fontSize: '10px', fontWeight: 700, letterSpacing: '0.16em',
                textTransform: 'uppercase', color: GOLD,
              }}>
                World Cup 2026
              </div>
              <div style={{ fontSize: '11px', color: '#8a8278' }}>
                Tournament hub →
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
            {matches.map(m => {
              const live = m.status === 'live' || m.status === 'halftime'
              const played = m.home_score !== null && m.away_score !== null
              return (
                <div key={m.id} style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  color: '#ddd8cc',
                  background: live ? 'rgba(200,160,64,0.1)' : 'rgba(255,255,255,0.03)',
                  border: `1px solid ${live ? '#8a7030' : '#262626'}`,
                  borderRadius: '6px',
                  padding: '6px 10px',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}>
                  <Logo url={m.home_team?.logo_url} />
                  <span>{m.home_team?.name}</span>
                  <span style={{
                    fontFamily: 'Georgia, serif',
                    fontWeight: 700,
                    color: live ? GOLD : played ? '#eee8dc' : '#525050',
                    fontSize: played || live ? '13px' : '11px',
                  }}>
                    {played || live
                      ? `${m.home_score}–${m.away_score}`
                      : new Date(m.kickoff_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })}
                  </span>
                  <span>{m.away_team?.name}</span>
                  <Logo url={m.away_team?.logo_url} />
                  {live && <span style={{ fontSize: '9px', color: GOLD, fontWeight: 700, letterSpacing: '0.08em' }}>LIVE</span>}
                </div>
              )
            })}
          </div>
        </div>
        {/* Pastel rainbow underline */}
        <div style={{ display: 'flex', height: '3px' }}>
          {PASTELS.map(c => <div key={c} style={{ flex: 1, background: c }} />)}
        </div>
      </div>
    </Link>
  )
}
