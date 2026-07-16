import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { slugifyPlayerName } from '@/lib/slugify'
import { parseVsQuery, getTeamIds } from '@/lib/search'
import { rateLimit } from '@/lib/rate-limit'
import { headers } from 'next/headers'
import Image from 'next/image'
import Link from '@/components/LocaleLink'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { localizedAlternates } from '@/lib/i18n/metadata'
import { getDictionary } from '@/lib/i18n/dictionaries'
import type { Metadata } from 'next'

const MAX_QUERY_LENGTH = 60

// Search-result pages are ?q=-driven, near-infinite in variety and mostly
// thin/duplicate of content indexed elsewhere — the standard SEO pattern is
// noindex,follow: keep it out of the index but still let crawlers follow
// the team/player/match links it surfaces.
export async function generateMetadata(
  { params }: { params: Promise<{ locale: string }> }
): Promise<Metadata> {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  return {
    title: locale === 'tr' ? 'Ara' : 'Search',
    alternates: localizedAlternates('/search', locale),
    robots: { index: false, follow: true },
  }
}

async function searchMatches(q: string) {
  const supabase = createSupabaseAdminClient()

  const vsQuery = parseVsQuery(q)

  if (vsQuery) {
    const { teamA: rawA, teamB: rawB } = vsQuery
    const [idsA, idsB] = await Promise.all([
      getTeamIds(supabase, rawA),
      getTeamIds(supabase, rawB),
    ])

    if (idsA.length === 0 || idsB.length === 0) {
      return { matches: [], vsMode: true, teamA: rawA, teamB: rawB }
    }

    const selectClause = `
      id, home_score, away_score, status, kickoff_at, round,
      home_team:teams!matches_home_team_id_fkey(id, name),
      away_team:teams!matches_away_team_id_fkey(id, name),
      season:seasons(year, competition:competitions(name, slug))
    `
    const [dir1, dir2] = await Promise.all([
      supabase.from('matches').select(selectClause)
        .in('home_team_id', idsA).in('away_team_id', idsB)
        .order('kickoff_at', { ascending: false }).limit(25),
      supabase.from('matches').select(selectClause)
        .in('home_team_id', idsB).in('away_team_id', idsA)
        .order('kickoff_at', { ascending: false }).limit(25),
    ])

    const combined = [...(dir1.data ?? []), ...(dir2.data ?? [])]
    combined.sort((a, b) => new Date(b.kickoff_at).getTime() - new Date(a.kickoff_at).getTime())

    return { matches: combined.slice(0, 40), vsMode: true, teamA: rawA, teamB: rawB }
  }

  // Single team
  const teamIds = await getTeamIds(supabase, q)
  if (teamIds.length === 0) return { matches: [], vsMode: false }

  const { data: matches } = await supabase
    .from('matches')
    .select(`
      id, home_score, away_score, status, kickoff_at, round,
      home_team:teams!matches_home_team_id_fkey(id, name),
      away_team:teams!matches_away_team_id_fkey(id, name),
      season:seasons(year, competition:competitions(name, slug))
    `)
    .or(`home_team_id.in.(${teamIds.join(',')}),away_team_id.in.(${teamIds.join(',')})`)
    .order('kickoff_at', { ascending: false })
    .limit(50)

  return { matches: matches ?? [], vsMode: false }
}

type PlayerResult = {
  id: string
  name: string
  slug: string
  position: string | null
  appearances: number
  goals: number
  current_team: { name: string; logo_url: string | null } | null
}

type CompetitionResult = { name: string; slug: string; logo_url: string | null }
type MemberResult = { username: string; avatar_url: string | null }

// Relevance-ranked via pg_trgm similarity() (scripts/migrate-search-trgm.sql)
// instead of alphabetical ILIKE — same RPCs the navbar dropdown uses, so
// results are consistent between the two search surfaces.
async function searchPlayers(q: string): Promise<PlayerResult[]> {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase.rpc('search_players', { q, slug_q: slugifyPlayerName(q), max_rows: 8 })
  if (error) console.error('[search] search_players RPC failed:', error.message)
  return (data ?? []).map((p: {
    id: string; name: string; slug: string; position: string | null
    appearances: number; goals: number; team_name: string | null; team_logo_url: string | null
  }) => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    position: p.position,
    appearances: p.appearances,
    goals: p.goals,
    current_team: p.team_name ? { name: p.team_name, logo_url: p.team_logo_url } : null,
  }))
}

async function searchCompetitions(q: string): Promise<CompetitionResult[]> {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase.rpc('search_competitions', { q, max_rows: 5 })
  if (error) console.error('[search] search_competitions RPC failed:', error.message)
  return data ?? []
}

async function searchMembers(q: string): Promise<MemberResult[]> {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase.rpc('search_users', { q, max_rows: 5 })
  if (error) console.error('[search] search_users RPC failed:', error.message)
  return data ?? []
}

/** Best-effort client IP from Vercel's forwarded header — Server Components don't get a Request object. */
async function clientIpFromHeaders(): Promise<string> {
  const h = await headers()
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
}

function formatDate(dateStr: string, locale: 'en' | 'tr') {
  return new Date(dateStr).toLocaleDateString(locale === 'tr' ? 'tr-TR' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ q?: string }>
}) {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const dict = await getDictionary(locale)
  const t = dict.pages.searchResults
  const s = dict.search
  const { q } = await searchParams
  const query = (q?.trim() ?? '').slice(0, MAX_QUERY_LENGTH)

  // Unauthenticated, crawlable page hitting the service-role client directly
  // — same per-IP limit as the sibling API routes (search-suggest,
  // search-matches) so it can't be used to farm DB/RPC calls.
  const rateLimited = query.length >= 2
    ? !(await rateLimit(`search-page:${await clientIpFromHeaders()}`, 30, 60_000))
    : false

  const isVsQuery = !!parseVsQuery(query)
  const [{ matches, vsMode, teamA, teamB }, players, competitions, members] = query.length >= 2 && !rateLimited
    ? await Promise.all([
        searchMatches(query),
        isVsQuery ? Promise.resolve([]) : searchPlayers(query),
        isVsQuery ? Promise.resolve([]) : searchCompetitions(query),
        isVsQuery ? Promise.resolve([]) : searchMembers(query),
      ])
    : [{ matches: [], vsMode: false, teamA: undefined, teamB: undefined }, [], [], []]

  return (
    <div className="container" style={{ padding: '40px 20px' }}>

      <div style={{ marginBottom: '32px' }}>
        <h1 style={{
          fontFamily: 'Georgia, serif',
          fontSize: '24px',
          fontWeight: 700,
          color: '#eee8dc',
          marginBottom: '6px',
        }}>
          {vsMode
            ? `${teamA} ${s.versus} ${teamB}`
            : query
              ? t.resultsFor.replace('{query}', query)
              : t.title}
        </h1>
        {query && (
          <p style={{ fontSize: '13px', color: '#525050' }}>
            {matches.length} {matches.length === 1 ? t.match : t.matches} {t.found}
            {vsMode && ` · ${t.headToHead}`}
          </p>
        )}
      </div>

      {!query && (
        <div style={{ fontSize: '14px', color: '#525050', fontStyle: 'italic' }}>
          {t.intro}
        </div>
      )}

      {rateLimited && (
        <div style={{ fontSize: '14px', color: '#525050', fontStyle: 'italic' }}>
          {t.rateLimited}
        </div>
      )}

      {players.length > 0 && (
        <div style={{ marginBottom: '32px' }}>
          <h2 style={{
            fontSize: '12px',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            color: '#8a8278',
            marginBottom: '8px',
          }}>
            {s.players}
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {players.map((p) => (
              <Link key={p.id} href={`/players/${p.slug}`} style={{ textDecoration: 'none' }}>
                <div className="search-row" style={{
                  display: 'grid',
                  gridTemplateColumns: '28px 1fr auto',
                  alignItems: 'center',
                  gap: '14px',
                }}>
                  {p.current_team?.logo_url ? (
                    <Image src={p.current_team.logo_url} alt="" width={24} height={24} style={{ objectFit: 'contain' }} />
                  ) : (
                    <div style={{ width: 24, height: 24, borderRadius: '50%', background: '#242424' }} />
                  )}
                  <div>
                    <div style={{ fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>{p.name}</div>
                    <div style={{ fontSize: '11px', color: '#525050' }}>
                      {[p.current_team?.name, p.position].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div style={{ fontSize: '12px', color: '#8a8278' }}>
                    {p.appearances} {t.appearances} · {p.goals} {t.goals}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {competitions.length > 0 && (
        <div style={{ marginBottom: '32px' }}>
          <h2 style={{
            fontSize: '12px', fontWeight: 700, textTransform: 'uppercase',
            letterSpacing: '0.06em', color: '#8a8278', marginBottom: '8px',
          }}>
            {s.competitions}
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {competitions.map((c) => (
              <Link key={c.slug} href={`/leagues/${c.slug}`} style={{ textDecoration: 'none' }}>
                <div className="search-row" style={{ display: 'grid', gridTemplateColumns: '28px 1fr', alignItems: 'center', gap: '14px' }}>
                  {c.logo_url ? (
                    <Image src={c.logo_url} alt="" width={24} height={24} style={{ objectFit: 'contain' }} />
                  ) : (
                    <div style={{ width: 24, height: 24, borderRadius: '50%', background: '#242424' }} />
                  )}
                  <div style={{ fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>{c.name}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {members.length > 0 && (
        <div style={{ marginBottom: '32px' }}>
          <h2 style={{
            fontSize: '12px', fontWeight: 700, textTransform: 'uppercase',
            letterSpacing: '0.06em', color: '#8a8278', marginBottom: '8px',
          }}>
            {s.members}
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {members.map((m) => (
              <Link key={m.username} href={`/members/${m.username}`} style={{ textDecoration: 'none' }}>
                <div className="search-row" style={{ display: 'grid', gridTemplateColumns: '28px 1fr', alignItems: 'center', gap: '14px' }}>
                  {m.avatar_url ? (
                    <Image src={m.avatar_url} alt="" width={24} height={24} style={{ borderRadius: '50%', objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: 24, height: 24, borderRadius: '50%', background: '#242424' }} />
                  )}
                  <div style={{ fontSize: '14px', color: '#c8946a', fontWeight: 500 }}>@{m.username}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {query && matches.length === 0 && players.length === 0 && competitions.length === 0 && members.length === 0 && (
        <div style={{ fontSize: '14px', color: '#525050', fontStyle: 'italic' }}>
          {t.noResults.replace('{query}', query)}
          {vsMode && ` ${t.checkTeamNames}`}
        </div>
      )}

      {matches.length > 0 && (players.length > 0 || competitions.length > 0 || members.length > 0) && (
        <h2 style={{
          fontSize: '12px',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          color: '#8a8278',
          marginBottom: '8px',
        }}>
          {s.matches}
        </h2>
      )}

      {matches.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          {(matches as any[]).map((m) => {
            const isFinished = m.status === 'finished'
            const isLive = m.status === 'live' || m.status === 'halftime'
            return (
              <Link key={m.id} href={`/match/${m.id}`} style={{ textDecoration: 'none' }}>
                <div className="search-row">
                  <div style={{ fontSize: '11px', color: '#525050', lineHeight: 1.4 }}>
                    <div>{m.season?.competition?.name}</div>
                    <div>{formatDate(m.kickoff_at, locale)}</div>
                  </div>
                  <div className="search-team-name" style={{ fontSize: '14px', color: '#ddd8cc', fontWeight: 500, textAlign: 'right' }}>
                    {m.home_team?.name}
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    {isFinished || isLive ? (
                      <span style={{
                        fontFamily: 'Georgia, serif',
                        fontSize: '15px',
                        fontWeight: 700,
                        color: isLive ? '#d06858' : '#eee8dc',
                      }}>
                        {m.home_score} – {m.away_score}
                      </span>
                    ) : (
                      <span style={{ fontSize: '12px', color: '#525050' }}>{s.versus}</span>
                    )}
                  </div>
                  <div className="search-team-name" style={{ fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>
                    {m.away_team?.name}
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
