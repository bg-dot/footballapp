// football-data.org sync — 2025/26 season
// Usage:
//   node scripts/sync-fd.js                          full season sync
//   node scripts/sync-fd.js --days=2                 last 2 days across all competitions
//   node scripts/sync-fd.js --competition=world-cup  single competition
//   node scripts/sync-fd.js --days=2 --competition=world-cup  combined
//
// Free tier: 10 req/min. Script waits 6s between competitions automatically.
// Negative api_football_id values (-fd_id) are used to avoid collision with
// existing API-Football IDs (which are all positive).

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const FD_KEY       = process.env.FOOTBALL_DATA_KEY

if (!FD_KEY) {
  console.error('Missing FOOTBALL_DATA_KEY in .env.local')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

// Competitions available on the free tier
const COMPETITIONS = [
  { slug: 'premier-league',   fdId: 2021, season: 2025 },
  { slug: 'la-liga',          fdId: 2014, season: 2025 },
  { slug: 'bundesliga',       fdId: 2002, season: 2025 },
  { slug: 'serie-a',          fdId: 2019, season: 2025 },
  { slug: 'ligue-1',          fdId: 2015, season: 2025 },
  { slug: 'eredivisie',       fdId: 2003, season: 2025 },
  { slug: 'liga-portugal',    fdId: 2017, season: 2025 },
  { slug: 'champions-league', fdId: 2001, season: 2025 },
  { slug: 'europa-league',    fdId: 2146, season: 2025 },
  { slug: 'world-cup',        fdId: 2000, season: 2026 },
]

function mapStatus(s) {
  return {
    SCHEDULED: 'scheduled', TIMED: 'scheduled',
    LIVE: 'live', IN_PLAY: 'live',
    EXTRA_TIME: 'live', PENALTY_SHOOTOUT: 'live',
    PAUSED: 'halftime',
    FINISHED: 'finished', AWARDED: 'finished',
    POSTPONED: 'postponed', SUSPENDED: 'postponed',
    CANCELLED: 'cancelled',
  }[s] ?? 'scheduled'
}

async function fdFetch(path) {
  const res = await fetch(`https://api.football-data.org/v4${path}`, {
    headers: { 'X-Auth-Token': FD_KEY },
  })
  if (res.status === 429) {
    console.log('[api] rate limited — waiting 60s')
    await new Promise(r => setTimeout(r, 60_000))
    return fdFetch(path)
  }
  if (res.status === 403) {
    console.warn(`[skip] ${path} — 403 (not available on this plan tier)`)
    return null
  }
  if (!res.ok) throw new Error(`football-data.org ${path} → ${res.status}`)
  return res.json()
}

// Returns the UUID of an existing or newly inserted team
async function resolveTeam(fdTeam) {
  // Match by name — teams already loaded from 2024 API-Football data reused here
  const { data: existing } = await supabase
    .from('teams')
    .select('id')
    .eq('name', fdTeam.name)
    .maybeSingle()

  if (existing) return existing.id

  const { data: created } = await supabase
    .from('teams')
    .insert({
      name:       fdTeam.name,
      short_name: fdTeam.shortName || fdTeam.tla || null,
      logo_url:   fdTeam.crest || null,
    })
    .select('id')
    .single()

  return created?.id ?? null
}

function mapRound(m) {
  // For knockout stages football-data.org sets matchday to the LEG number
  // (1 or 2), so "Matchday ${matchday}" would stamp every knockout match
  // "Matchday 1"/"Matchday 2". Prefer the stage label there; only group /
  // league phases use the real matchday counter.
  const KNOCKOUT_LABELS = {
    PLAYOFFS:           'Knockout Round Play-offs',
    LAST_16:            'Round of 16',
    ROUND_OF_16:        'Round of 16',
    QUARTER_FINALS:     'Quarter-finals',
    SEMI_FINALS:        'Semi-finals',
    THIRD_PLACE:        'Third Place',
    FINAL:              'Final',
  }
  if (m.stage && KNOCKOUT_LABELS[m.stage]) return KNOCKOUT_LABELS[m.stage]
  if (m.stage === 'GROUP_STAGE' && m.group) {
    const group = m.group.replace('GROUP_', 'Group ')
    return m.matchday ? `${group} · Matchday ${m.matchday}` : group
  }
  if (m.matchday) return `Matchday ${m.matchday}`
  if (m.stage === 'GROUP_STAGE') return 'Group Stage'
  return m.stage ?? null
}

async function syncCompetition(slug, fdId, season, dateRange = null) {
  const { data: comp } = await supabase
    .from('competitions')
    .select('id')
    .eq('slug', slug)
    .single()

  if (!comp) {
    console.warn(`[skip] "${slug}" not found in DB — add it first`)
    return
  }

  const { data: seasonRow } = await supabase
    .from('seasons')
    .upsert(
      { competition_id: comp.id, year: String(season), current: true },
      { onConflict: 'competition_id, year' }
    )
    .select('id')
    .single()

  const params = dateRange
    ? `dateFrom=${dateRange.from}&dateTo=${dateRange.to}`
    : `season=${season}`
  const data = await fdFetch(`/competitions/${fdId}/matches?${params}`)
  if (!data) return
  const { matches } = data
  console.log(`[api] ${slug} ${season} — ${matches.length} matches fetched`)

  let upserted = 0
  for (const m of matches) {
    if (!m.homeTeam?.name || !m.awayTeam?.name) continue

    const [homeId, awayId] = await Promise.all([
      resolveTeam(m.homeTeam),
      resolveTeam(m.awayTeam),
    ])
    if (!homeId || !awayId) continue

    await supabase.from('matches').upsert({
      season_id:       seasonRow.id,
      home_team_id:    homeId,
      away_team_id:    awayId,
      home_score:      m.score?.fullTime?.home ?? null,
      away_score:      m.score?.fullTime?.away ?? null,
      status:          mapStatus(m.status),
      kickoff_at:      new Date(m.utcDate).toISOString(),
      round:           mapRound(m),
      // Only set venue when fd provides one — never wipe a value that
      // came from another source.
      ...(m.venue ? { venue: m.venue } : {}),
      api_football_id: -m.id, // negative = football-data.org source
    }, { onConflict: 'api_football_id' })

    upserted++
  }

  console.log(`[sync] ${slug}: ${upserted} matches upserted`)
}

const compFilter = process.argv.find(a => a.startsWith('--competition='))?.split('=')[1] ?? null
const daysArg    = process.argv.find(a => a.startsWith('--days='))?.split('=')[1]

const targetComps = compFilter
  ? COMPETITIONS.filter(c => c.slug === compFilter)
  : COMPETITIONS

if (compFilter && targetComps.length === 0) {
  console.error(`Unknown slug: ${compFilter}. Valid: ${COMPETITIONS.map(c => c.slug).join(', ')}`)
  process.exit(1)
}

let dateRange = null
if (daysArg) {
  const days = parseInt(daysArg, 10)
  const from = new Date(); from.setDate(from.getDate() - days)
  const to   = new Date(); to.setDate(to.getDate() + 1) // dateTo is exclusive in the API
  const fmt  = d => d.toISOString().slice(0, 10)
  dateRange  = { from: fmt(from), to: fmt(to) }
  console.log(`[sync] date range: ${dateRange.from} → ${dateRange.to}`)
}

for (const { slug, fdId, season } of targetComps) {
  await syncCompetition(slug, fdId, season, dateRange)
  await new Promise(r => setTimeout(r, 6_000)) // stay under 10 req/min
}

console.log('[sync] done')
