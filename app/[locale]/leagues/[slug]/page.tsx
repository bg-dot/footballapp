import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import { localizedAlternates } from '@/lib/i18n/metadata'
import { t as interpolate } from '@/lib/i18n/interpolate'
import { cache } from 'react'
import type { Metadata } from 'next'
import Link from '@/components/LocaleLink'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import RoundSchedule from '@/components/RoundSchedule'
import JsonLd from '@/components/JsonLd'
import { sportsOrganizationLd, breadcrumbLd } from '@/lib/seo'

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
  'world-cup':         '/logos/world-cup.png',
}

// cache() shares the result between generateMetadata and the page render
const getLeague = cache(async (slug: string) => {
  const supabase = createSupabaseAdminClient()
  const { data } = await supabase
    .from('competitions')
    .select('id, name, slug, country, logo_url')
    .eq('slug', slug)
    .single()
  return data as { id: string; name: string; slug: string; country: string | null; logo_url: string | null } | null
})

export async function generateMetadata(
  { params }: { params: Promise<{ slug: string; locale: string }> }
): Promise<Metadata> {
  const { slug, locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const league = await getLeague(slug)
  if (!league) return {}

  const title = locale === 'tr'
    ? `${league.name} — Fikstür, Sonuçlar ve Puan Durumu`
    : `${league.name} — Fixtures, Results & Standings`
  const description = locale === 'tr'
    ? `${league.name}${league.country ? ` (${league.country})` : ''} fikstürü, canlı skorlar, sonuçlar, puan durumu ve taraftar puanları 90X'te.`
    : `${league.name}${league.country ? ` (${league.country})` : ''} fixtures, live scores, results, standings and fan ratings on 90X.`

  return {
    title,
    description,
    alternates: localizedAlternates(`/leagues/${league.slug}`, locale),
    openGraph: { title, description, type: 'website', url: locale === 'tr' ? `/tr/leagues/${league.slug}` : `/leagues/${league.slug}` },
    twitter: { card: 'summary_large_image', title, description },
  }
}

async function getStandings(competitionId: string, seasonYear?: string) {
  const supabase = createSupabaseAdminClient()

  const { data: seasons } = await supabase
    .from('seasons')
    .select('id, year')
    .eq('competition_id', competitionId)
    .order('year', { ascending: false })

  if (!seasons || seasons.length === 0) return { rows: [], year: null }

  const targetYear = seasonYear ?? seasons[0].year
  const season = seasons.find(s => s.year === targetYear) ?? seasons[0]

  const { data } = await supabase
    .from('standings')
    .select('*, team:teams(id, name, logo_url)')
    .eq('season_id', season.id)
    .order('position', { ascending: true })

  return { rows: (data ?? []) as any[], year: season.year }
}

export default async function LeagueDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; locale: string }>
  searchParams: Promise<{ season?: string; round?: string }>
}) {
  const { slug, locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const dict = await getDictionary(locale)
  const sp = await searchParams

  const league = await getLeague(slug)
  if (!league) notFound()

  const { rows: standings, year: standingsYear } = await getStandings(league.id, sp.season)
  const logoSrc = LOCAL_LOGOS[slug] || league.logo_url

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh', padding: '32px 0' }}>
      <JsonLd data={sportsOrganizationLd(league)} />
      <JsonLd data={breadcrumbLd([
        { name: 'Home', path: '/' },
        { name: 'Leagues', path: '/leagues' },
        { name: league.name, path: `/leagues/${league.slug}` },
      ])} />
      <div className="container">

        {/* Breadcrumb + header */}
        <div style={{ marginBottom: '28px' }}>
          <div style={{ fontSize: '12px', color: '#6a6460', marginBottom: '12px', display: 'flex', gap: '6px', alignItems: 'center' }}>
            <Link href="/" style={{ color: '#6a6460' }}>{dict.leagues.breadcrumbHome}</Link>
            <span>›</span>
            <Link href="/leagues" style={{ color: '#6a6460' }}>{dict.leagues.breadcrumbLeagues}</Link>
            <span>›</span>
            <span style={{ color: '#a09888' }}>{league.name}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            {logoSrc && (
              <img
                src={logoSrc}
                alt={league.name}
                style={{ height: '36px', width: 'auto', objectFit: 'contain' }}
              />
            )}
            <div>
              <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '24px', fontWeight: 700, color: '#eee8dc', lineHeight: 1.2 }}>
                {league.name}
              </h1>
              {league.country && (
                <div style={{ fontSize: '12px', color: '#525050', marginTop: '2px' }}>{league.country}</div>
              )}
            </div>
          </div>

          {/* Crawlable intro copy — the league page's search snippet */}
          <p style={{ fontSize: '14px', color: '#8a8278', lineHeight: 1.6, marginTop: '14px', maxWidth: '640px' }}>
            {interpolate(dict.leagues.intro, {
              league: league.name,
              season: standingsYear ? interpolate(dict.leagues.introSeason, { year: standingsYear }) : '',
              leader: standings.length > 0 && standings[0]?.team?.name
                ? interpolate(dict.leagues.introLeader, { team: standings[0].team.name })
                : '',
            })}
          </p>
        </div>

        {/* Two-column layout */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: '40px', alignItems: 'start' }}>

          {/* Left — fixtures by round */}
          <div>
            <div className="section-header" style={{ marginBottom: '16px' }}>
              <span style={{ fontFamily: 'Georgia, serif', fontSize: '15px', fontWeight: 700, color: '#eee8dc' }}>
                Fixtures
              </span>
            </div>
            <Suspense fallback={<div style={{ color: '#525050', fontSize: '13px', padding: '16px 0' }}>{dict.leagues.loadingFixtures}</div>}>
              <RoundSchedule
                competitionSlug={slug}
                currentSeason={sp.season}
                currentRound={sp.round}
                basePath={`/leagues/${slug}`}
              />
            </Suspense>
          </div>

          {/* Right — standings */}
          <div style={{ position: 'sticky', top: '24px' }}>
            <div className="section-header" style={{ marginBottom: '16px' }}>
              <span style={{ fontFamily: 'Georgia, serif', fontSize: '15px', fontWeight: 700, color: '#eee8dc' }}>
                Standings
              </span>
              {standingsYear && (
                <span style={{ fontSize: '12px', color: '#525050' }}>
                  {standingsYear}/{String(parseInt(standingsYear) + 1).slice(-2)}
                </span>
              )}
            </div>

            {standings.length > 0 ? (
              <StandingsTable rows={standings} clubLabel={dict.leagues.club} ptsLabel={dict.leagues.pts} />
            ) : (
              <div style={{
                background: '#1e1e1e',
                border: '1px solid #2e2e2e',
                borderRadius: '4px',
                padding: '20px',
                fontSize: '13px',
                color: '#525050',
                fontStyle: 'italic',
              }}>
                No standings data yet. Run <code style={{ fontSize: '11px', color: '#8a8278' }}>node scripts/sync.js --mode=standings</code> to sync.
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  )
}

function StandingsTable({ rows, clubLabel, ptsLabel }: { rows: any[]; clubLabel: string; ptsLabel: string }) {
  return (
    <div style={{ background: '#1e1e1e', border: '1px solid #2e2e2e', borderRadius: '4px', overflow: 'hidden' }}>
      {/* Header */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: '26px 1fr 28px 28px 28px 28px 28px 36px',
        padding: '8px 12px',
        borderBottom: '1px solid #2e2e2e',
        fontSize: '10px',
        fontWeight: 700,
        color: '#525050',
        letterSpacing: '0.06em',
        textTransform: 'uppercase',
        gap: '2px',
      }}>
        <span>#</span>
        <span>{clubLabel}</span>
        <span style={{ textAlign: 'center' }}>MP</span>
        <span style={{ textAlign: 'center' }}>W</span>
        <span style={{ textAlign: 'center' }}>D</span>
        <span style={{ textAlign: 'center' }}>L</span>
        <span style={{ textAlign: 'center' }}>GD</span>
        <span style={{ textAlign: 'center' }}>{ptsLabel}</span>
      </div>

      {rows.map((s, i) => (
        <div
          key={s.id}
          style={{
            display: 'grid',
            gridTemplateColumns: '26px 1fr 28px 28px 28px 28px 28px 36px',
            padding: '7px 12px',
            borderBottom: i < rows.length - 1 ? '1px solid #1a1a1a' : 'none',
            fontSize: '12px',
            color: '#b8b4aa',
            alignItems: 'center',
            gap: '2px',
          }}
        >
          <span style={{ color: '#525050', fontSize: '11px', fontWeight: 600 }}>{s.position}</span>
          <span style={{
            color: '#ddd8cc',
            fontWeight: 500,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontSize: '12px',
          }}>
            {s.team?.name ?? '—'}
          </span>
          <span style={{ textAlign: 'center' }}>{s.played}</span>
          <span style={{ textAlign: 'center', color: '#7dc97b' }}>{s.won}</span>
          <span style={{ textAlign: 'center' }}>{s.drawn}</span>
          <span style={{ textAlign: 'center', color: '#d06858' }}>{s.lost}</span>
          <span style={{ textAlign: 'center', color: s.goal_difference > 0 ? '#7dc97b' : s.goal_difference < 0 ? '#d06858' : '#b8b4aa' }}>
            {s.goal_difference > 0 ? `+${s.goal_difference}` : s.goal_difference}
          </span>
          <span style={{ textAlign: 'center', fontWeight: 700, color: '#eee8dc' }}>{s.points}</span>
        </div>
      ))}
    </div>
  )
}
