// Stadium hero photos, shared by the match page and the tickets page.

// Team keyword → stadium photo (checked against home team first, then away)
const TEAM_PHOTOS: Record<string, string> = {
  'alanyaspor':          '/stadiums/alanyaspor.jpeg',
  'arsenal':             '/stadiums/arsenalstadium.jpg',
  'aston villa':         '/stadiums/astonvilla.jpg',
  'barcelona':           '/stadiums/barcelona.jpg',
  'bayern':              '/stadiums/bayern.jpeg',
  'besiktas':            '/stadiums/besiktas.jpeg',
  'beşiktaş':            '/stadiums/besiktas.jpeg',
  'bournemouth':         '/stadiums/bournemouth.jpg',
  'chelsea':             '/stadiums/chelsea.jpg',
  'dortmund':            '/stadiums/dortmund.jpg',
  'fenerbah':            '/stadiums/fenerbahce2.jpg',
  'fiorentina':          '/stadiums/fiorentinastadium.jpg',
  'galatasaray':         '/stadiums/galatasaray.jpg',
  'goztepe':             '/stadiums/goztepe.jpg',
  'göztepe':             '/stadiums/goztepe.jpg',
  'internazionale':      '/stadiums/interatmosphere.jpg',
  'inter milan':         '/stadiums/interatmosphere.jpg',
  'juventus':            '/stadiums/juventusstadium.jpg',
  'kocaelispor':         '/stadiums/kocaelispor.jpg',
  'liverpool':           '/stadiums/liverpoolatmosphere.jpg',
  'manchester city':     '/stadiums/mancity.jpg',
  'man city':            '/stadiums/mancity.jpg',
  'marseille':           '/stadiums/marseille.jpg',
  'ac milan':            '/stadiums/milansansiro.jpg',
  'manchester united':   '/stadiums/oldtrafford.jpg',
  'man united':          '/stadiums/oldtrafford.jpg',
  'paris saint-germain': '/stadiums/psgstadium.jpg',
  'real madrid':         '/stadiums/realmadrid.jpg',
  'rennes':              '/stadiums/rennes.jpg',
  'samsunspor':          '/stadiums/samsunspor.jpg',
  'tottenham':           '/stadiums/tottenham.jpg',
  'trabzonspor':         '/stadiums/trabzonspor.jpg',
}

// Competition fallback photos
const COMPETITION_PHOTOS: Record<string, string> = {
  'premier-league':    '/stadiums/oldtrafford.jpg',
  'bundesliga':        '/stadiums/dortmund.jpg',
  'serie-a':           '/stadiums/milansansiro.jpg',
  'ligue-1':           '/stadiums/marseille.jpg',
  'la-liga':           '/stadiums/barcelona.jpg',
  'champions-league':  '/stadiums/ucl.jpg',
  'europa-league':     '/stadiums/stadiumatmosphere.jpg',
  'conference-league': '/stadiums/uecl.png',
  'super-lig':         '/stadiums/superlig.jpeg',
  'world-cup':         '/stadiums/worldcup.jpg',
  'eredivisie':        '/stadiums/aestheticfootball2.jpg',
  'liga-portugal':     '/stadiums/aestheticfootball3.jpg',
}

const AESTHETIC_FALLBACKS = [
  '/stadiums/aestheticfootball.jpg',
  '/stadiums/aestheticfootball2.jpg',
  '/stadiums/aestheticfootball3.jpg',
  '/stadiums/aestheticfootball5.jpg',
  '/stadiums/generalaestheticball.jpg',
  '/stadiums/stadiumatmosphere.jpg',
  '/stadiums/worldcup2.jpg',
]

export type HeroPhotoMatch = {
  id: string
  home_team?: { name?: string | null } | null
  away_team?: { name?: string | null } | null
  season?: { competition?: { slug?: string | null } | null } | null
}

export function getHeroPhoto(match: HeroPhotoMatch): string {
  const home = (match.home_team?.name ?? '').toLowerCase()
  const away = (match.away_team?.name ?? '').toLowerCase()
  const slug = match.season?.competition?.slug ?? ''

  for (const [key, photo] of Object.entries(TEAM_PHOTOS)) {
    if (home.includes(key)) return photo
  }
  for (const [key, photo] of Object.entries(TEAM_PHOTOS)) {
    if (away.includes(key)) return photo
  }

  if (COMPETITION_PHOTOS[slug]) return COMPETITION_PHOTOS[slug]

  // Deterministic pick from aesthetics using match ID so it's stable across renders
  const hash = match.id.split('').reduce((acc: number, c: string) => acc + c.charCodeAt(0), 0)
  return AESTHETIC_FALLBACKS[hash % AESTHETIC_FALLBACKS.length]
}
