// ============================================================
// Fill missing matchweek (`round`) values.
//
// Trust model: a round value is only treated as OFFICIAL if the
// match row came from API-Football (api_football_id != null).
// Rounds on BSD-imported rows (api_football_id null) are always
// recomputed — they were either empty or previously derived by
// this script, so recomputing is safe and idempotent. This also
// self-repairs seasons that an earlier version of this script
// mis-filled (e.g. Championship 2025, where the only anchors were
// 6 play-off matches labeled "Semifinals"/"Final" and the whole
// regular season got sucked into those two rounds).
//
// Strategies per season:
//
// 1. Anchored fill (seasons WITH official anchors):
//    Official rounds define date windows (min/max kickoff per
//    round label). Each non-official match is assigned the round
//    whose window is nearest to its kickoff. Works for leagues
//    ("Regular Season - 12") and cups ("Round of 16", ...) alike.
//
// 2. Matchday clustering (league seasons with NO official anchors):
//    Matches are partitioned chronologically into matchdays: walk
//    them in kickoff order and start a new round as soon as a team
//    appears a second time in the current round. Unlike per-team
//    round counters, this is date-faithful — a duplicate or missing
//    fixture cannot shift every later match of a team into the
//    wrong week, and postponed matches land in the round actually
//    played on that date. Matches beyond the theoretical
//    2*(teams-1) rounds are labeled "Play-offs".
//
// 3. Cup seasons with no official anchors (e.g. UCL 2021) are
//    skipped — week numbers make no sense for knockout football.
//
// Usage:
//   node scripts/derive-rounds.js              # dry run
//   node scripts/derive-rounds.js --apply      # write round values
//   node scripts/derive-rounds.js --debug      # per-season detail
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const apply = process.argv.includes('--apply');
const debug = process.argv.includes('--debug');

const CUP_COMPETITIONS = ['UEFA Champions League', 'UEFA Europa League', 'UEFA Conference League', 'FIFA World Cup'];

async function fetchAll(table, select) {
  const rows = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase.from(table).select(select).range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows;
}

const hasRound = (m) => m.round != null && m.round !== '';
// Official: API-Football rows, plus BSD-linked rows whose round was
// backfilled from BSD's round_name/round_number (scripts/bsd-rounds.js).
// Run bsd-rounds.js --apply BEFORE this script so true rounds anchor
// the few remaining unsourced rows instead of being guessed over.
const isTrusted = (m) => m.api_football_id != null || m.bsd_event_id != null;
const isOfficial = (m) => hasRound(m) && isTrusted(m);

// ── Strategy 1: anchored fill ────────────────────────────────
function anchoredFill(rows) {
  const windows = new Map(); // round label -> { min, max }
  for (const m of rows) {
    if (!isOfficial(m)) continue;
    const t = new Date(m.kickoff_at).getTime();
    const w = windows.get(m.round);
    if (!w) windows.set(m.round, { min: t, max: t });
    else {
      w.min = Math.min(w.min, t);
      w.max = Math.max(w.max, t);
    }
  }

  const updates = [];
  for (const m of rows) {
    if (isOfficial(m)) continue; // rows with sourced rounds untouched
    const t = new Date(m.kickoff_at).getTime();
    let best = null;
    let bestDist = Infinity;
    for (const [label, w] of windows.entries()) {
      const dist = t < w.min ? w.min - t : t > w.max ? t - w.max : 0;
      if (dist < bestDist) {
        bestDist = dist;
        best = label;
      }
    }
    if (best != null && best !== m.round) updates.push({ id: m.id, round: best });
  }
  return updates;
}

// ── Strategy 2: matchday clustering ──────────────────────────
function gapFillDerive(rows) {
  const sorted = [...rows].sort((a, b) => new Date(a.kickoff_at) - new Date(b.kickoff_at));

  const teams = new Set();
  for (const m of sorted) {
    teams.add(m.home_team_id);
    teams.add(m.away_team_id);
  }
  const maxRound = 2 * (teams.size - 1);

  let round = 1;
  let inRound = new Set(); // team ids seen in the current matchday
  const updates = [];
  for (const m of sorted) {
    if (inRound.has(m.home_team_id) || inRound.has(m.away_team_id)) {
      round++;
      inRound = new Set();
    }
    inRound.add(m.home_team_id);
    inRound.add(m.away_team_id);
    if (isOfficial(m)) continue; // rows with sourced rounds keep their labels
    const label = round > maxRound ? 'Play-offs' : `Regular Season - ${round}`;
    if (label !== m.round) updates.push({ id: m.id, round: label });
  }
  return { updates, maxRound };
}

async function main() {
  console.log('Fetching seasons, competitions...');
  const seasons = await fetchAll('seasons', 'id, year, competition_id');
  const competitions = await fetchAll('competitions', 'id, name');
  const compById = new Map(competitions.map((c) => [c.id, c]));
  const seasonById = new Map(seasons.map((s) => [s.id, s]));

  console.log('Fetching all matches...');
  const matches = await fetchAll('matches', 'id, season_id, home_team_id, away_team_id, kickoff_at, round, api_football_id, bsd_event_id');
  console.log(`${matches.length} matches total.\n`);

  const bySeason = new Map();
  for (const m of matches) {
    if (!bySeason.has(m.season_id)) bySeason.set(m.season_id, []);
    bySeason.get(m.season_id).push(m);
  }

  let matchesUpdated = 0;
  const allUpdates = [];

  for (const [seasonId, rows] of bySeason.entries()) {
    const season = seasonById.get(seasonId);
    const comp = season ? compById.get(season.competition_id) : null;
    const label = `${comp?.name ?? '?'} ${season?.year ?? '?'}`;
    const isCup = CUP_COMPETITIONS.includes(comp?.name);

    const officialCount = rows.filter(isOfficial).length;
    const unofficialCount = rows.filter((m) => !isOfficial(m)).length;

    if (debug) {
      console.log(`[debug] season_id=${seasonId} ${label} — ${rows.length} matches, ${officialCount} official anchors, ${unofficialCount} BSD rows`);
    }
    if (unofficialCount === 0) continue;

    // For league seasons, sparse anchors are dangerous: e.g. Championship
    // 2025's only official rounds were 6 play-off matches ("Semifinals"/
    // "Final"), and anchored fill would pull the entire regular season into
    // those two rounds. Require anchors to cover a meaningful share of the
    // season; otherwise gap-fill the BSD rows (official rows stay untouched).
    const anchorsUsable = isCup ? officialCount > 0 : officialCount >= rows.length * 0.25;

    if (anchorsUsable) {
      const updates = anchoredFill(rows);
      if (updates.length > 0) {
        console.log(`[anchored] ${label} — ${updates.length} of ${rows.length} matches (${officialCount} official anchors)`);
        allUpdates.push(...updates);
      }
    } else if (isCup) {
      console.log(`[skip] ${label} — cup competition with no official anchors, left untouched`);
    } else {
      const { updates, maxRound } = gapFillDerive(rows);
      if (updates.length > 0) {
        const playoffs = updates.filter((u) => u.round === 'Play-offs').length;
        console.log(
          `[derived] ${label} — ${updates.length} of ${rows.length} matches, rounds 1-${maxRound}${playoffs ? `, ${playoffs} labeled Play-offs` : ''}`
        );
        allUpdates.push(...updates);
      }
    }
  }

  if (apply) {
    // Batch: one update per distinct round value (chunked).
    const byRound = new Map();
    for (const u of allUpdates) {
      if (!byRound.has(u.round)) byRound.set(u.round, []);
      byRound.get(u.round).push(u.id);
    }
    const CHUNK = 200;
    let done = 0;
    for (const [round, ids] of byRound.entries()) {
      for (let i = 0; i < ids.length; i += CHUNK) {
        const chunk = ids.slice(i, i + CHUNK);
        const { error } = await supabase.from('matches').update({ round }).in('id', chunk);
        if (error) {
          console.log(`  [error] failed to update ${chunk.length} matches (round="${round}"): ${error.message}`);
          continue;
        }
        matchesUpdated += chunk.length;
        done += chunk.length;
        if (done % 2000 < CHUNK) console.log(`  ...${done}/${allUpdates.length} updated`);
      }
    }
  }

  console.log(`\nDone. ${allUpdates.length} match(es) to update.`);
  if (apply) console.log(`${matchesUpdated} match(es) updated.`);
  else if (allUpdates.length > 0) console.log('Re-run with --apply to write round values.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
