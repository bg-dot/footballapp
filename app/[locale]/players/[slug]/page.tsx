import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { localizedAlternates } from '@/lib/i18n/metadata'
import { slugifyPlayerName } from '@/lib/slugify'
import Link from 'next/link'
import PlayerRating from '@/components/PlayerRating'
import JsonLd from '@/components/JsonLd'
import { personLd, breadcrumbLd } from '@/lib/seo'

// Lineup names drift between matches ("K. Mbappé" vs "Kylian Mbappé"), and
// ambiguous names ("J. Martinez") are keyed per team — so links built from
// lineup names don't always hit a row exactly. When the exact slug misses,
// look for compatible candidates and redirect to the canonical slug:
//   - team-suffixed versions of the same slug ("j-martinez-inter")
//   - initial <-> full first name bridges ("kylian-mbappe" <-> "k-mbappe")
// A ?team= hint (added by lineup links) disambiguates same-named players.
async function resolvePlayerSlug(slug: string, teamHint: string | null): Promise<string | null> {
  const supabase = createSupabaseAdminClient()

  const { data: exact } = await supabase
    .from('players').select('slug').eq('slug', slug).maybeSingle()
  if (exact) return null // canonical already

  const patterns = [`${slug}-%`]
  const tokens = slug.split('-')
  if (tokens.length >= 2) {
    const [first, ...rest] = tokens
    const restStr = rest.join('-')
    if (first.length > 1) {
      // "kylian-mbappe" → rows stored under the abbreviated "k-mbappe"
      patterns.push(`${first[0]}-${restStr}`, `${first[0]}-${restStr}-%`)
    } else {
      // "k-mbappe" → rows stored under the full first name
      patterns.push(`${first}%-${restStr}`, `${first}%-${restStr}-%`)
    }
  }

  const results = await Promise.all(
    patterns.map(p => supabase.from('players').select('slug, appearances').like('slug', p).limit(10))
  )
  const bySlug = new Map<string, { slug: string; appearances: number }>()
  for (const r of results) for (const row of r.data ?? []) bySlug.set(row.slug, row)
  let candidates = [...bySlug.values()]
  if (candidates.length === 0) return slug // nothing better — let it 404

  if (teamHint) {
    const hintTokens = slugifyPlayerName(teamHint).split('-').filter(t => t.length > 2)
    const hinted = candidates.filter(c => hintTokens.some(t => c.slug.includes(t)))
    if (hinted.length > 0) candidates = hinted
  }

  candidates.sort((a, b) => (b.appearances ?? 0) - (a.appearances ?? 0))
  return candidates[0].slug
}

// cache() shares the result between generateMetadata and the page render
const getPlayer = cache(async (slug: string) => {
  const supabase = createSupabaseAdminClient()

  const { data: player } = await supabase
    .from('players')
    .select(`
      id, name, slug, position, appearances, goals, own_goals, yellow_cards, red_cards,
      first_seen_at, last_seen_at,
      short_name, specific_position, nationality, date_of_birth, height_cm, weight_kg,
      preferred_foot, market_value_eur, contract_until, bsd_rating, potential,
      injury_risk, attributes, strengths, weaknesses,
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
        team:teams(id, name, logo_url),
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

  const sortedAppearances = (appearancesRes.data ?? [])
    .filter((a: any) => a.match)
    .sort((a: any, b: any) => new Date(b.match.kickoff_at).getTime() - new Date(a.match.kickoff_at).getTime())

  // Current team = the team of the most recent appearance. The stored
  // current_team_id can be stale (merges don't recompute it), and showing
  // Mbappé at "Clermont" while every recent match is Real Madrid is exactly
  // that bug — so the live appearances win, with the stored value as fallback.
  const latestTeam = (sortedAppearances.find((a) => a.team)?.team as
    | { id: string; name: string; logo_url: string | null }
    | undefined) ?? null

  return {
    player,
    appearances: sortedAppearances.slice(0, 20),
    currentTeam: latestTeam ?? (player.current_team as unknown as { name: string; logo_url: string | null } | null),
    ratingSummary: ratingRes.data,
  }
})

export async function generateMetadata(
  { params }: { params: Promise<{ slug: string; locale: string }> }
): Promise<Metadata> {
  const { slug, locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const result = await getPlayer(slug)
  if (!result) return {}

  const { player, currentTeam } = result
  const bits = [player.specific_position ?? player.position, currentTeam?.name].filter(Boolean)
  const title = `${player.name}${bits.length ? ` — ${bits.join(', ')}` : ''}`
  const statLine = [
    player.appearances ? `${player.appearances} appearances` : null,
    player.goals ? `${player.goals} goals` : null,
  ].filter(Boolean).join(', ')
  const description = `${player.name}${currentTeam ? ` (${currentTeam.name})` : ''}${
    statLine ? ` — ${statLine}.` : '.'
  } Career stats, fan ratings and match history on 90X.`

  return {
    title,
    description,
    alternates: localizedAlternates(`/players/${player.slug}`, locale),
    openGraph: { title, description, type: 'profile', url: `/players/${player.slug}` },
    twitter: { card: 'summary', title, description },
  }
}

async function getUserRating(playerId: string) {
  try {
    const supabase = await createSupabaseServerClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { isLoggedIn: false, rating: null }

    const { data } = await supabase
      .from('user_player_ratings')
      .select('rating')
      .eq('user_id', user.id)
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

function ageFromDOB(dob: string | null): number | null {
  if (!dob) return null
  const birth = new Date(dob)
  const now = new Date()
  let age = now.getFullYear() - birth.getFullYear()
  if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age--
  return age
}

function formatMarketValue(eur: number | null): string | null {
  if (eur == null) return null
  if (eur >= 1_000_000) return `€${(eur / 1_000_000).toFixed(1)}M`
  if (eur >= 1_000) return `€${(eur / 1_000).toFixed(0)}K`
  return `€${eur}`
}

const ATTRIBUTE_LABELS: Record<string, string> = {
  attacking: 'Attacking', technical: 'Technical', tactical: 'Tactical',
  defending: 'Defending', creativity: 'Creativity',
}

// BSD sometimes returns untranslated placeholder keys ("trait_4",
// "weakness_2") mixed in with real labels ("Playmaking"). Drop the
// placeholders and prettify any snake_case stragglers instead of rendering
// raw keys as chips.
function cleanTraits(values: string[] | null | undefined): string[] {
  return (values ?? [])
    .filter(v => !/^[a-z]+_\d+$/i.test(v.trim()))
    .map(v => v.includes('_')
      ? v.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
      : v)
}

function AttributeBar({ label, value }: { label: string; value: number }) {
  return (
    <div style={{ marginBottom: '8px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#8a8278', marginBottom: '3px' }}>
        <span>{label}</span>
        <span style={{ color: '#ddd8cc', fontWeight: 600 }}>{value}</span>
      </div>
      <div style={{ height: '4px', borderRadius: '2px', background: '#2a2a2a', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${Math.min(100, value)}%`, background: '#c8782a' }} />
      </div>
    </div>
  )
}

export default async function PlayerPage({ params, searchParams }: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ team?: string }>
}) {
  const { slug } = await params
  const { team: teamHint } = await searchParams

  const canonical = await resolvePlayerSlug(slug, teamHint?.trim() || null)
  if (canonical && canonical !== slug) redirect(`/players/${canonical}`)

  const data = await getPlayer(canonical ?? slug)
  if (!data) notFound()

  const { player, appearances, currentTeam, ratingSummary } = data
  const { isLoggedIn, rating } = await getUserRating(player.id)
  const team = currentTeam

  return (
    <div className="container" style={{ padding: '40px 20px', maxWidth: '720px' }}>
      <JsonLd data={personLd(player, team?.name ?? null)} />
      <JsonLd data={breadcrumbLd([
        { name: 'Home', path: '/' },
        { name: 'Players', path: '/players' },
        { name: player.name, path: `/players/${player.slug}` },
      ])} />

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

      {/* BSD profile card */}
      {(player.nationality || player.date_of_birth || player.bsd_rating != null) && (
        <div style={{
          display: 'flex', flexWrap: 'wrap', gap: '24px', marginBottom: '24px',
          padding: '20px 24px', background: '#161616', border: '1px solid #242424', borderRadius: '8px',
        }}>
          <div style={{ flex: '1 1 200px' }}>
            <div style={{ fontSize: '10px', color: '#5a5858', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 700, marginBottom: '10px' }}>
              Profile
            </div>
            <div style={{ fontSize: '13px', color: '#ddd8cc', lineHeight: 1.8 }}>
              {player.nationality && <div>Nationality: <strong>{player.nationality}</strong></div>}
              {player.date_of_birth && <div>Age: <strong>{ageFromDOB(player.date_of_birth)}</strong></div>}
              {(player.height_cm || player.weight_kg) && (
                <div>
                  {player.height_cm && <>Height: <strong>{player.height_cm} cm</strong></>}
                  {player.height_cm && player.weight_kg && '  ·  '}
                  {player.weight_kg && <>Weight: <strong>{player.weight_kg} kg</strong></>}
                </div>
              )}
              {player.preferred_foot && <div>Preferred foot: <strong>{player.preferred_foot}</strong></div>}
              {player.specific_position && <div>Specific position: <strong>{player.specific_position}</strong></div>}
              {formatMarketValue(player.market_value_eur) && (
                <div>Market value: <strong style={{ color: '#7fc56f' }}>{formatMarketValue(player.market_value_eur)}</strong></div>
              )}
              {player.bsd_rating != null && (
                <div>Rating: <strong style={{ color: '#e8b830' }}>{player.bsd_rating}</strong></div>
              )}
              {player.potential && <div>Potential: <strong>{player.potential}</strong></div>}
            </div>
            {(player.strengths?.length > 0 || player.weaknesses?.length > 0) && (
              <div style={{ marginTop: '12px', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {cleanTraits(player.strengths).map((s: string) => (
                  <span key={s} style={{
                    fontSize: '11px', padding: '3px 8px', borderRadius: '4px',
                    background: 'rgba(80,160,80,0.12)', border: '1px solid rgba(80,160,80,0.3)', color: '#7fc56f',
                  }}>{s}</span>
                ))}
                {cleanTraits(player.weaknesses).map((w: string) => (
                  <span key={w} style={{
                    fontSize: '11px', padding: '3px 8px', borderRadius: '4px',
                    background: 'rgba(208,104,88,0.12)', border: '1px solid rgba(208,104,88,0.3)', color: '#d06858',
                  }}>{w}</span>
                ))}
              </div>
            )}
          </div>

          {player.attributes && Object.keys(player.attributes).length > 0 && (
            <div style={{ flex: '1 1 200px' }}>
              <div style={{ fontSize: '10px', color: '#5a5858', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 700, marginBottom: '10px' }}>
                Attributes
              </div>
              {Object.entries(player.attributes)
                .filter(([key, value]) => typeof value === 'number' && ATTRIBUTE_LABELS[key])
                .map(([key, value]) => (
                  <AttributeBar key={key} label={ATTRIBUTE_LABELS[key]} value={value as number} />
                ))}
            </div>
          )}
        </div>
      )}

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
