// ============================================================
// Backfill missing cup rounds from football-data.org.
//
// BSD has no round_name/round_number for older UCL seasons
// (bsd-rounds.js reports "125 events without round info" for UCL
// 2021 etc.), so those matches sit with round=null forever. FD
// covers UCL back several seasons and provides matchday + stage.
//
// This script ONLY writes the `round` column onto EXISTING match
// rows whose round is missing — it never inserts rows, so it's
// safe for past seasons regardless of how they were imported.
// Matching is by kickoff within 48h + both team names sharing a
// significant token (FD names vs our names differ in suffixes).
//
// If the free FD tier 403s on an old season, that season is
// reported as unavailable and the gap stands.
//
// Usage:
//   node scripts/fd-rounds.js                 # dry run, all targets
//   node scripts/fd-rounds.js --year=2021     # one season
//   node scripts/fd-rounds.js --apply
// ============================================================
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

const apply = process.argv.includes('--apply')
const yearFilter = process.argv.find(a => a.startsWith('--year='))?.split('=')[1]

// slug -> football-data.org competition id
const TARGETS = [
  { slug: 'champions-league', fdId: 2001, years: [2021, 2022, 2023, 2024] },
  { slug: 'europa-league',    fdId: 2146, years: [2021, 2022, 2023, 2024] },
]

const MS_48H = 48 * 60 * 60 * 1000

async function fdFetch(path) {
  const res = await fetch(`https://api.football-data.org/v4${path}`, {
    headers: { 'X-Auth-Token': FD_KEY },
  })
  if (res.status === 429) {
    console.log('[api] rate limited — waiting 60s')
    await new Promise(r => setTimeout(r, 60_000))
    return fdFetch(path)
  }
  if (res.status === 403) return { forbidden: true }
  if (!res.ok) throw new Error(`football-data.org ${path} -> ${res.status}`)
  return res.json()
}

async function fetchAll(table, select, filter) {
  const rows = []
  const pageSize = 1000
  for (let from = 0; ; from += pageSize) {
    let q = supabase.from(table).select(select).range(from, from + pageSize - 1)
    if (filter) q = filter(q)
    const { data, error } = await q
    if (error) throw error
    rows.push(...data)
    if (data.length < pageSize) break
  }
  return rows
}

function mapRound(m) {
  const KNOCKOUT_LABELS = {
    PLAYOFFS:       'Knockout Round Play-offs',
    LAST_16:        'Round of 16',
    ROUND_OF_16:    'Round of 16',
    QUARTER_FINALS: 'Quarter-finals',
    SEMI_FINALS:    'Semi-finals',
    THIRD_PLACE:    'Third Place',
    FINAL:          'Final',
  }
  if (m.stage && KNOCKOUT_LABELS[m.stage]) return KNOCKOUT_LABELS[m.stage]
  if (m.matchday) return `Matchday ${m.matchday}`
  if (m.stage === 'GROUP_STAGE') return 'Group Stage'
  return m.stage ?? null
}

const STOPWORDS = new Set([
  'fc', 'cf', 'afc', 'ac', 'as', 'sc', 'ssc', 'sk', 'fk', 'bk', 'if', 'sv',
  'club', 'de', 'real', 'cp', 'cd', 'us', 'uc', 'ca', 'the',
])
function tokens(name) {
  return name
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 3 && !STOPWORDS.has(t) && !/^\d+$/.test(t))
}
function namesMatch(a, b) {
  const ta = tokens(a)
  const tb = new Set(tokens(b))
  return ta.some(t => tb.has(t))
}

async function main() {
  const competitions = await fetchAll('competitions', 'id, name, slug')
  const compBySlug = new Map(competitions.map(c => [c.slug, c]))
  const seasons = await fetchAll('seasons', 'id, year, competition_id')
  const teams = await fetchAll('teams', 'id, name')
  const teamName = new Map(teams.map(t => [t.id, t.name]))

  let totalFixed = 0
  let totalUnmatched = 0

  for (const target of TARGETS) {
    const comp = compBySlug.get(target.slug)
    if (!comp) continue

    for (const year of target.years) {
      if (yearFilter && String(year) !== yearFilter) continue
      const season = seasons.find(s => s.competition_id === comp.id && String(s.year) === String(year))
      if (!season) continue

      const ours = await fetchAll(
        'matches',
        'id, home_team_id, away_team_id, kickoff_at, round',
        q => q.eq('season_id', season.id)
      )
      const missing = ours.filter(m => (m.round == null || m.round === '') && m.kickoff_at)
      if (missing.length === 0) continue

      console.log(`\n=== ${comp.name} ${year} — ${missing.length}/${ours.length} matches missing round ===`)
      const data = await fdFetch(`/competitions/${target.fdId}/matches?season=${year}`)
      if (data?.forbidden) {
        console.log('  [unavailable] football-data.org returned 403 for this season on the current plan')
        continue
      }
      const fdMatches = (data?.matches ?? []).filter(m => m.utcDate && m.homeTeam?.name && m.awayTeam?.name)
      console.log(`  ${fdMatches.length} FD matches fetched`)

      for (const m of missing) {
        const home = teamName.get(m.home_team_id) ?? ''
        const away = teamName.get(m.away_team_id) ?? ''
        const t = new Date(m.kickoff_at).getTime()
        const candidates = fdMatches.filter(f =>
          Math.abs(new Date(f.utcDate).getTime() - t) <= MS_48H &&
          namesMatch(home, f.homeTeam.name) &&
          namesMatch(away, f.awayTeam.name)
        )
        if (candidates.length !== 1) {
          totalUnmatched++
          console.log(`  [no match] ${m.kickoff_at} ${home} vs ${away} — ${candidates.length} FD candidates`)
          continue
        }
        const round = mapRound(candidates[0])
        if (round == null) { totalUnmatched++; continue }
        console.log(`  ${apply ? '[set]' : '[would set]'} ${m.kickoff_at} ${home} vs ${away} -> "${round}"`)
        if (apply) {
          const { error } = await supabase.from('matches').update({ round }).eq('id', m.id)
          if (error) { console.log(`    [error] ${error.message}`); continue }
        }
        totalFixed++
      }
      // free tier: 10 req/min
      await new Promise(r => setTimeout(r, 6000))
    }
  }

  console.log(`\nDone. ${totalFixed} round(s) ${apply ? 'written' : 'to write'}, ${totalUnmatched} unmatched.`)
  if (!apply && totalFixed > 0) console.log('Re-run with --apply to write.')
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})
