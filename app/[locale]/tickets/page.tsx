import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getHeroPhoto } from '@/lib/hero-photo'
import MatchTicket, { TicketData } from '@/components/MatchTicket'
import StadiumMap, { StadiumPoint } from '@/components/StadiumMap'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import { t as interpolate } from '@/lib/i18n/interpolate'
import { localizedAlternates } from '@/lib/i18n/metadata'
import type { Metadata } from 'next'

export const dynamic = 'force-dynamic'

// Personal, auth-gated page — must never be indexed, but still needs its
// own canonical/hreflang instead of silently inheriting the homepage's.
export async function generateMetadata(
  { params }: { params: Promise<{ locale: string }> }
): Promise<Metadata> {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const dict = await getDictionary(locale)
  return {
    title: dict.pages.tickets.metaTitle,
    alternates: localizedAlternates('/tickets', locale),
    robots: { index: false, follow: false },
  }
}

// Every match marked as "watched at the stadium" becomes a keepsake ticket
async function getTickets(userId: string, username: string): Promise<TicketData[]> {
  const supabase = createSupabaseAdminClient()
  const { data } = await supabase
    .from('user_match_logs')
    .select(`
      watched_at, attended_with, attended_with_user_id,
      match:matches(
        id, kickoff_at, venue, home_score, away_score,
        home_team:teams!matches_home_team_id_fkey(name, logo_url),
        away_team:teams!matches_away_team_id_fkey(name, logo_url),
        season:seasons(competition:competitions(name, slug))
      )
    `)
    .eq('user_id', userId)
    .eq('attended', true)
    .order('watched_at', { ascending: false })
    .limit(50)

  type LogMatch = {
    id: string
    kickoff_at: string
    venue: string | null
    home_team?: { name?: string; logo_url?: string | null } | null
    away_team?: { name?: string; logo_url?: string | null } | null
    season?: { competition?: { name?: string; slug?: string | null } | null } | null
  }
  type LogRow = {
    watched_at: string
    attended_with?: string | null
    attended_with_user_id?: string | null
    match: LogMatch | null
  }
  return ((data ?? []) as unknown as LogRow[])
    .filter((r): r is LogRow & { match: LogMatch } => !!r.match)
    .map(r => ({
      matchId: r.match.id,
      home: r.match.home_team?.name ?? 'Home',
      away: r.match.away_team?.name ?? 'Away',
      homeLogo: r.match.home_team?.logo_url ?? null,
      awayLogo: r.match.away_team?.logo_url ?? null,
      kickoffAt: r.match.kickoff_at,
      venue: r.match.venue ?? null,
      competition: r.match.season?.competition?.name ?? null,
      photoUrl: getHeroPhoto(r.match),
      username,
      withName: r.attended_with ?? null,
      withIsUser: !!r.attended_with_user_id,
    }))
}

// Coordinates for the venues this user has visited (from the venues table,
// populated by scripts/geocode-venues.js). Venues without coordinates yet
// simply don't appear on the map.
async function getStadiumPoints(tickets: TicketData[]): Promise<StadiumPoint[]> {
  const names = [...new Set(tickets.map(t => t.venue).filter((v): v is string => !!v))]
  if (names.length === 0) return []

  const supabase = createSupabaseAdminClient()
  const { data } = await supabase
    .from('venues')
    .select('name, city, country, lat, lng')
    .in('name', names)
    .not('lat', 'is', null)

  const countByVenue: Record<string, number> = {}
  for (const t of tickets) {
    if (t.venue) countByVenue[t.venue] = (countByVenue[t.venue] ?? 0) + 1
  }

  return (data ?? []).map(v => ({
    name: v.name,
    city: v.city,
    country: v.country,
    lat: v.lat,
    lng: v.lng,
    matchCount: countByVenue[v.name] ?? 0,
  }))
}

export default async function TicketsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: rawLocale } = await params
  const dict = await getDictionary(hasLocale(rawLocale) ? rawLocale : defaultLocale)
  const tk = dict.pages.tickets

  const authClient = await createSupabaseServerClient()
  const { data: { user: authUser } } = await authClient.auth.getUser()
  if (!authUser) redirect('/login?next=/tickets')

  const admin = createSupabaseAdminClient()
  const { data: user } = await admin
    .from('users')
    .select('username')
    .eq('id', authUser.id)
    .single()

  const tickets = await getTickets(authUser.id, user?.username ?? 'fan')
  const stadiumPoints = await getStadiumPoints(tickets)

  return (
    <div className="container" style={{ padding: '48px 20px', maxWidth: '860px' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '28px', fontWeight: 700, color: '#eee8dc', marginBottom: '8px' }}>
        {tk.title}
      </h1>
      <p style={{ fontSize: '14px', color: '#8a8278', marginBottom: '32px' }}>
        {tickets.length > 0
          ? interpolate(tk.subtitleWithCount, { count: tickets.length, matchWord: tickets.length === 1 ? tk.match : tk.matches })
          : tk.subtitleEmpty}
      </p>

      {stadiumPoints.length > 0 && <StadiumMap points={stadiumPoints} />}

      {tickets.length > 0 && (() => {
        const venues = new Set(tickets.map(t => t.venue).filter(Boolean)).size
        const countries = new Set(stadiumPoints.map(p => p.country).filter(Boolean)).size
        const comps = new Set(tickets.map(t => t.competition).filter(Boolean)).size
        const thisYear = tickets.filter(t => new Date(t.kickoffAt).getFullYear() === new Date().getFullYear()).length
        const stats = [
          { value: tickets.length, label: tk.statMatchesLive },
          { value: venues, label: venues === 1 ? tk.stadium : tk.stadiums },
          ...(countries > 0 ? [{ value: countries, label: countries === 1 ? tk.country : tk.countries }] : []),
          { value: comps, label: comps === 1 ? tk.competition : tk.competitions },
          { value: thisYear, label: interpolate(tk.inYear, { year: new Date().getFullYear() }) },
        ]
        return (
          <div style={{
            display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '28px',
          }}>
            {stats.map(s => (
              <div key={s.label} style={{
                flex: 1, minWidth: '120px', background: '#1e1e1e', border: '1px solid #2e2e2e',
                borderRadius: '6px', padding: '14px', textAlign: 'center',
              }}>
                <div style={{ fontFamily: 'Georgia, serif', fontSize: '22px', fontWeight: 700, color: '#eee8dc' }}>
                  {s.value}
                </div>
                <div style={{ fontSize: '11px', color: '#8a8278', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: '2px' }}>
                  {s.label}
                </div>
              </div>
            ))}
          </div>
        )
      })()}

      {tickets.length === 0 ? (
        <div style={{
          background: '#1e1e1e', border: '1px solid #2e2e2e', borderRadius: '6px',
          padding: '32px', textAlign: 'center', color: '#8a8278', fontSize: '14px',
        }}>
          {tk.emptyText}
          <span style={{ color: '#c8a040' }}> {tk.atStadiumButton}</span> {tk.emptySuffix}
          <div style={{ marginTop: '14px' }}>
            <Link href="/matches" style={{ color: '#c8782a', fontWeight: 600 }}>{tk.browseMatches}</Link>
          </div>
        </div>
      ) : (
        tickets.map(ticket => (
          <div key={ticket.matchId} style={{ marginBottom: '8px' }}>
            <Link
              href={`/match/${ticket.matchId}`}
              style={{ fontSize: '12px', color: '#8a8278', display: 'inline-block', marginBottom: '6px' }}
            >
              {ticket.home} {tk.vs} {ticket.away} →
            </Link>
            <MatchTicket ticket={ticket} />
          </div>
        ))
      )}
    </div>
  )
}
