// ============================================================
// World Cup 2026 venues from BSD's World Cup API.
//
// backfill-venues.js stamped World Cup matches with each home team's
// most common (club/national) stadium — wrong, the tournament is
// played at neutral venues in the US/Mexico/Canada. This script fixes
// ONLY World Cup season matches and touches nothing else; the general
// venue logic stays as-is.
//
// Venue data comes from BSD's World Cup 2026 endpoints
// (https://sports.bzzoiro.com/docs/football/#tag/v2-World-Cup-2026).
// The exact response shape isn't pinned down here: the script tries
// the known endpoint paths in order and pulls the stadium from the
// usual field names. Run --inspect first to dump a raw sample so you
// can see what the API actually returns; if the fields differ, the
// CANDIDATE lists below are the only things to adjust.
//
// Matching BSD events to our rows: by matches.bsd_event_id when set,
// otherwise by team pair (via teams.bsd_team_id) + kickoff within 48h.
//
// Usage:
//   node scripts/bsd-worldcup-venues.js --inspect   # dump one raw event
//   node scripts/bsd-worldcup-venues.js             # dry run, report plan
//   node scripts/bsd-worldcup-venues.js --apply     # write venues
// ============================================================
import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

const BSD_BASE = 'https://sports.bzzoiro.com/api/v2'
const BSD_KEY = process.env.BIZZORIO_API_KEY
const authHeaders = { Authorization: `Token ${BSD_KEY}` }

const apply = process.argv.includes('--apply')
const inspect = process.argv.includes('--inspect')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function bsdFetch(path, params = {}, retries = 3) {
  const url = new URL(`${BSD_BASE}${path}`)
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v))
  })
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { headers: authHeaders })
      if (!res.ok) throw new Error(`${path} -> ${res.status} ${res.statusText}`)
      return res.json()
    } catch (err) {
      if (attempt >= retries) throw err
      const delay = 500 * 2 ** attempt
      console.warn(`  (fetch failed, retrying in ${delay}ms: ${err.message})`)
      await sleep(delay)
    }
  }
}

async function bsdFetchAll(path, params = {}) {
  const limit = 200
  let offset = 0
  const all = []
  for (;;) {
    const page = await bsdFetch(path, { ...params, limit, offset })
    const items = Array.isArray(page) ? page : page.results ?? []
    all.push(...items)
    const total = Array.isArray(page) ? items.length : page.count ?? items.length
    offset += items.length
    if (items.length === 0 || offset >= total) break
  }
  return all
}

// World Cup fixture endpoints to try, in order. The squads endpoint
// (/worldcup/squads/) is known to exist; these are its siblings.
const MATCH_ENDPOINT_CANDIDATES = [
  '/worldcup/matches/',
  '/worldcup/events/',
  '/worldcup/fixtures/',
  '/worldcup/schedule/',
]

// Field names the stadium tends to hide behind. Each candidate may be a
// plain string or an object with name/city.
const VENUE_FIELD_CANDIDATES = ['venue', 'stadium', 'venue_name', 'stadium_name', 'location', 'arena']

function extractVenue(event) {
  for (const field of VENUE_FIELD_CANDIDATES) {
    const v = event[field]
    if (!v) continue
    if (typeof v === 'string' && v.trim()) return v.trim()
    if (typeof v === 'object') {
      const name = v.name ?? v.stadium ?? v.title
      if (name) {
        const city = v.city ?? v.location ?? null
        return city && !String(name).includes(String(city)) ? `${name}, ${city}` : String(name)
      }
    }
  }
  return null
}

async function fetchWorldCupEvents() {
  for (const path of MATCH_ENDPOINT_CANDIDATES) {
    try {
      const events = await bsdFetchAll(path)
      if (events.length > 0) {
        console.log(`[bsd] ${events.length} events from ${path}`)
        return events
      }
      console.log(`[bsd] ${path} responded but returned 0 events, trying next`)
    } catch (err) {
      console.log(`[bsd] ${path} → ${err.message}`)
    }
  }
  throw new Error(
    'No World Cup fixture endpoint worked. Check the docs ' +
    '(https://sports.bzzoiro.com/docs/football/#tag/v2-World-Cup-2026) ' +
    'and add the right path to MATCH_ENDPOINT_CANDIDATES.'
  )
}

async function fetchAllRows(table, select, filter = (q) => q) {
  const rows = []
  const pageSize = 1000
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await filter(supabase.from(table).select(select)).range(from, from + pageSize - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < pageSize) break
  }
  return rows
}

async function main() {
  const events = await fetchWorldCupEvents()

  if (inspect) {
    console.log('\nRaw sample event:\n')
    console.log(JSON.stringify(events[0], null, 2))
    const withVenue = events.filter((e) => extractVenue(e))
    console.log(`\nextractVenue() finds a venue on ${withVenue.length}/${events.length} events.`)
    if (withVenue[0]) console.log(`Example: "${extractVenue(withVenue[0])}"`)
    return
  }

  // Our World Cup season + matches
  const { data: comp } = await supabase
    .from('competitions').select('id').eq('slug', 'world-cup').single()
  if (!comp) throw new Error('world-cup competition not found')
  const { data: seasons } = await supabase
    .from('seasons').select('id, year')
    .eq('competition_id', comp.id)
    .order('year', { ascending: false }).limit(1)
  const season = seasons?.[0]
  if (!season) throw new Error('world-cup season not found')

  const matches = await fetchAllRows(
    'matches',
    'id, home_team_id, away_team_id, kickoff_at, venue, bsd_event_id',
    (q) => q.eq('season_id', season.id)
  )
  console.log(`[db] ${matches.length} matches in World Cup ${season.year}`)

  const byBsdEventId = new Map(matches.filter((m) => m.bsd_event_id != null).map((m) => [m.bsd_event_id, m]))

  // For events we can't match by id: map BSD team ids → our team ids
  const teams = await fetchAllRows('teams', 'id, bsd_team_id', (q) => q.not('bsd_team_id', 'is', null))
  const ourTeamByBsdId = new Map(teams.map((t) => [t.bsd_team_id, t.id]))
  const MS_48H = 48 * 60 * 60 * 1000

  let planned = 0
  let updated = 0
  let unmatched = 0
  let noVenue = 0

  for (const event of events) {
    const venue = extractVenue(event)
    if (!venue) { noVenue++; continue }

    let match = event.id != null ? byBsdEventId.get(event.id) : undefined
    if (!match) {
      const homeId = ourTeamByBsdId.get(event.home_team_id)
      const awayId = ourTeamByBsdId.get(event.away_team_id)
      const eventTime = event.event_date ? new Date(event.event_date).getTime() : null
      if (homeId && awayId && eventTime != null) {
        match = matches.find(
          (m) =>
            m.home_team_id === homeId &&
            m.away_team_id === awayId &&
            Math.abs(new Date(m.kickoff_at).getTime() - eventTime) <= MS_48H
        )
      }
    }
    if (!match) { unmatched++; continue }
    if (match.venue === venue) continue

    planned++
    console.log(`  ${match.kickoff_at?.slice(0, 10)}  "${match.venue ?? '—'}" → "${venue}"`)

    if (!apply) continue
    const { error } = await supabase.from('matches').update({ venue }).eq('id', match.id)
    if (error) {
      console.log(`  [error] ${match.id}: ${error.message}`)
      continue
    }
    updated++
  }

  console.log(
    `\nDone. ${planned} venue change(s) ${apply ? `applied (${updated} written)` : 'planned (dry run)'}; ` +
    `${unmatched} BSD events unmatched, ${noVenue} without venue data.`
  )
  if (!apply && planned > 0) console.log('Re-run with --apply to write them.')
  if (unmatched > 0 || noVenue === events.length) {
    console.log('If numbers look off, run with --inspect to see the raw event shape.')
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
