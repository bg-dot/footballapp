import { siteUrl } from '@/lib/site'

// schema.org JSON-LD builders for the SEO-critical pages. Kept as plain
// object builders (no classes/deps) so they're trivially testable.

type MatchLike = {
  id: string
  status: string
  kickoff_at: string | null
  home_score: number | null
  away_score: number | null
  home_team?: { name?: string | null } | null
  away_team?: { name?: string | null } | null
  season?: { competition?: { name?: string | null } | null } | null
  venue?: string | null
}

export function sportsEventLd(match: MatchLike): Record<string, unknown> {
  const home = match.home_team?.name ?? 'Home'
  const away = match.away_team?.name ?? 'Away'
  const finished = match.status === 'finished'

  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'SportsEvent',
    name: `${home} vs ${away}`,
    sport: 'https://en.wikipedia.org/wiki/Association_football',
    url: `${siteUrl()}/match/${match.id}`,
    eventStatus:
      match.status === 'postponed'
        ? 'https://schema.org/EventPostponed'
        : match.status === 'cancelled'
          ? 'https://schema.org/EventCancelled'
          : 'https://schema.org/EventScheduled',
    homeTeam: { '@type': 'SportsTeam', name: home },
    awayTeam: { '@type': 'SportsTeam', name: away },
    competitor: [
      { '@type': 'SportsTeam', name: home },
      { '@type': 'SportsTeam', name: away },
    ],
  }
  if (match.kickoff_at) ld.startDate = match.kickoff_at
  if (match.season?.competition?.name) {
    ld.superEvent = { '@type': 'SportsEvent', name: match.season.competition.name }
  }
  if (match.venue) ld.location = { '@type': 'Place', name: match.venue }
  if (finished && match.home_score !== null && match.away_score !== null) {
    ld.description = `Final score: ${home} ${match.home_score}–${match.away_score} ${away}.`
  }
  return ld
}

type PlayerLike = {
  slug: string
  name: string
  nationality?: string | null
  date_of_birth?: string | null
  height_cm?: number | null
  position?: string | null
  specific_position?: string | null
}

export function personLd(
  player: PlayerLike,
  teamName?: string | null
): Record<string, unknown> {
  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: player.name,
    url: `${siteUrl()}/players/${player.slug}`,
  }
  const position = player.specific_position ?? player.position
  if (position) ld.jobTitle = `Football player (${position})`
  else ld.jobTitle = 'Football player'
  if (player.nationality) ld.nationality = player.nationality
  if (player.date_of_birth) ld.birthDate = player.date_of_birth
  if (player.height_cm) {
    ld.height = { '@type': 'QuantitativeValue', value: player.height_cm, unitCode: 'CMT' }
  }
  if (teamName) ld.affiliation = { '@type': 'SportsTeam', name: teamName }
  return ld
}

type LeagueLike = {
  slug: string
  name: string
  country?: string | null
  logo_url?: string | null
}

export function sportsOrganizationLd(league: LeagueLike): Record<string, unknown> {
  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'SportsOrganization',
    name: league.name,
    sport: 'https://en.wikipedia.org/wiki/Association_football',
    url: `${siteUrl()}/leagues/${league.slug}`,
  }
  if (league.country) ld.areaServed = league.country
  if (league.logo_url) ld.logo = league.logo_url
  return ld
}

export function breadcrumbLd(
  items: { name: string; path: string }[]
): Record<string, unknown> {
  const base = siteUrl()
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: `${base}${item.path}`,
    })),
  }
}
