// ============================================================
// World Cup 2026 group standings via BSD squad call-ups.
//
// The football-data.org feed doesn't carry group letters in our
// matches.round values, so groups are sourced from BSD's
// /api/v2/worldcup/squads/?group=A..L endpoint: each group's squads
// reveal which national teams (BSD team ids) belong to it. Teams are
// mapped to our DB through teams.bsd_team_id, then P/W/D/L/GF/GA/Pts
// are computed from our own finished World Cup matches and upserted
// into `standings` with group_name set.
//
// Usage:
//   node scripts/bsd-worldcup.js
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

const GROUPS = 'ABCDEFGHIJKL'.split('')

async function main() {
  // World Cup season (latest year)
  const { data: comp, error: compErr } = await supabase
    .from('competitions').select('id').eq('slug', 'world-cup').single()
  if (compErr || !comp) throw new Error('world-cup competition not found')

  const { data: seasons } = await supabase
    .from('seasons').select('id, year')
    .eq('competition_id', comp.id)
    .order('year', { ascending: false }).limit(1)
  const season = seasons?.[0]
  if (!season) throw new Error('world-cup season not found')
  console.log(`World Cup season ${season.year} (${season.id})`)

  // BSD team id -> our team uuid
  const bsdToTeam = new Map()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('teams').select('id, name, bsd_team_id').range(from, from + 999)
    if (error) throw error
    if (!data || data.length === 0) break
    for (const t of data) if (t.bsd_team_id) bsdToTeam.set(t.bsd_team_id, t)
    if (data.length < 1000) break
  }
  console.log(`  → ${bsdToTeam.size} teams with a BSD id`)

  // Group letter per team, from squad call-ups
  const groupByTeamId = new Map() // our team uuid -> 'Group A'
  for (const g of GROUPS) {
    const rows = await bsdFetch('/worldcup/squads/', { group: g, limit: 200 })
    const list = Array.isArray(rows) ? rows : rows.results ?? []
    const bsdTeamIds = [...new Set(list.map(r => r.team_id))]
    let mapped = 0
    for (const bsdId of bsdTeamIds) {
      const team = bsdToTeam.get(bsdId)
      if (!team) continue
      groupByTeamId.set(team.id, `Group ${g}`)
      mapped++
    }
    console.log(`  Group ${g}: ${bsdTeamIds.length} teams in squads, ${mapped} mapped to our DB`)
    await sleep(300)
  }

  if (groupByTeamId.size === 0) {
    throw new Error('No teams mapped — check teams.bsd_team_id coverage for national teams')
  }

  // Compute standings from our finished matches
  const { data: matches, error: mErr } = await supabase
    .from('matches')
    .select('home_team_id, away_team_id, home_score, away_score, status, round')
    .eq('season_id', season.id)
  if (mErr) throw mErr

  // Not every national team resolves via bsd_team_id, so propagate group
  // membership through the fixture list: group-stage opponents are always
  // in the same group. Union-find over group-stage matches, then label
  // each component with the group letter of its already-mapped members.
  const isKnockout = (round) => round && /round of|quarter|semi|final|third|play-?off|knockout/i.test(round)
  const parent = new Map()
  const find = (x) => {
    if (!parent.has(x)) parent.set(x, x)
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)))
      x = parent.get(x)
    }
    return x
  }
  const union = (a, b) => {
    const ra = find(a), rb = find(b)
    if (ra !== rb) parent.set(ra, rb)
  }
  for (const m of matches ?? []) {
    if (isKnockout(m.round)) continue
    union(m.home_team_id, m.away_team_id)
  }
  const componentGroups = new Map() // root -> Set of group labels from seeds
  for (const [teamId, groupName] of groupByTeamId) {
    if (!parent.has(teamId)) continue
    const root = find(teamId)
    let set = componentGroups.get(root)
    if (!set) { set = new Set(); componentGroups.set(root, set) }
    set.add(groupName)
  }
  let propagated = 0
  for (const teamId of parent.keys()) {
    if (groupByTeamId.has(teamId)) continue
    const labels = componentGroups.get(find(teamId))
    if (labels && labels.size === 1) {
      groupByTeamId.set(teamId, [...labels][0])
      propagated++
    } else if (labels && labels.size > 1) {
      console.warn(`  ! team ${teamId}: ambiguous component (${[...labels].join(', ')}) — skipped`)
    }
  }
  console.log(`  → ${propagated} more teams placed via fixture propagation (${groupByTeamId.size} total)`)

  const stats = new Map() // team uuid -> row
  const get = (teamId) => {
    let s = stats.get(teamId)
    if (!s) {
      s = { played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, points: 0 }
      stats.set(teamId, s)
    }
    return s
  }

  for (const m of matches ?? []) {
    if (m.status !== 'finished' || m.home_score === null || m.away_score === null) continue
    // Only group-stage results count towards the tables.
    if (m.round && /round of|quarter|semi|final|third|play-?off|knockout/i.test(m.round)) continue
    const h = get(m.home_team_id)
    const a = get(m.away_team_id)
    h.played++; a.played++
    h.goals_for += m.home_score; h.goals_against += m.away_score
    a.goals_for += m.away_score; a.goals_against += m.home_score
    if (m.home_score > m.away_score) { h.won++; h.points += 3; a.lost++ }
    else if (m.home_score < m.away_score) { a.won++; a.points += 3; h.lost++ }
    else { h.drawn++; a.drawn++; h.points++; a.points++ }
  }

  // Build rows per group, sorted by Pts > GD > GF
  const byGroup = new Map()
  for (const [teamId, groupName] of groupByTeamId) {
    const s = stats.get(teamId) ?? { played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, points: 0 }
    let arr = byGroup.get(groupName)
    if (!arr) { arr = []; byGroup.set(groupName, arr) }
    arr.push({ team_id: teamId, ...s, goal_difference: s.goals_for - s.goals_against })
  }

  const upserts = []
  for (const [groupName, rows] of byGroup) {
    rows.sort((x, y) => y.points - x.points || y.goal_difference - x.goal_difference || y.goals_for - x.goals_for)
    rows.forEach((r, i) => {
      upserts.push({
        season_id: season.id,
        team_id: r.team_id,
        group_name: groupName,
        position: i + 1,
        played: r.played,
        won: r.won,
        drawn: r.drawn,
        lost: r.lost,
        goals_for: r.goals_for,
        goals_against: r.goals_against,
        goal_difference: r.goal_difference,
        points: r.points,
        updated_at: new Date().toISOString(),
      })
    })
  }

  const { error: upErr } = await supabase
    .from('standings')
    .upsert(upserts, { onConflict: 'season_id,team_id' })
  if (upErr) throw upErr

  console.log(`Done. ${upserts.length} standings rows upserted across ${byGroup.size} groups.`)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
