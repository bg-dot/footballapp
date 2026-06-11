// ============================================================
// Derive matchweek (`round`) numbers for seasons where it's
// completely missing.
//
// For each season where every match has round = null, sorts
// matches chronologically by kickoff_at and assigns round
// numbers using a per-team "matches played so far" counter:
//
//   round = max(homeCounter, awayCounter) + 1
//   then bump both counters to that round
//
// This mirrors a normal round-robin schedule (each team plays
// once per round) and is robust to postponed/rearranged
// fixtures, since it's based on how many games each team has
// already been assigned rather than calendar-week boundaries.
//
// Format matches API-Football's existing convention:
//   round: "Regular Season - <n>"
//
// Seasons that already have SOME rounds filled are skipped
// entirely (left untouched) and reported separately, since
// mixing derived numbering with official numbering risks
// inconsistency. Cup competitions (Champions League, Europa
// League, World Cup) naturally fall into this skipped bucket
// because they're partially filled already.
//
// Usage:
//   node scripts/derive-rounds.js              # dry run
//   node scripts/derive-rounds.js --apply      # write round values
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const apply = process.argv.includes('--apply');
const debug = process.argv.includes('--debug');

// Cup-format competitions (group stage + knockout rounds) don't fit a
// round-robin "Regular Season - N" numbering scheme, so they're skipped
// even when round is fully empty.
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

async function main() {
  console.log('Fetching seasons, competitions...');
  const seasons = await fetchAll('seasons', 'id, year, competition_id');
  const competitions = await fetchAll('competitions', 'id, name');
  const compById = new Map(competitions.map((c) => [c.id, c]));
  const seasonById = new Map(seasons.map((s) => [s.id, s]));

  console.log('Fetching all matches...');
  const matches = await fetchAll('matches', 'id, season_id, home_team_id, away_team_id, kickoff_at, round');
  console.log(`${matches.length} matches total.\n`);

  const bySeason = new Map();
  for (const m of matches) {
    if (!bySeason.has(m.season_id)) bySeason.set(m.season_id, []);
    bySeason.get(m.season_id).push(m);
  }

  let seasonsDerived = 0;
  let seasonsSkipped = 0;
  let matchesUpdated = 0;

  for (const [seasonId, rows] of bySeason.entries()) {
    const nullCount = rows.filter((m) => m.round == null || m.round === '').length;
    const allNull = nullCount === rows.length;
    const season = seasonById.get(seasonId);
    const comp = season ? compById.get(season.competition_id) : null;
    const label = `${comp?.name ?? '?'} ${season?.year ?? '?'}`;

    if (debug) {
      console.log(`[debug] season_id=${seasonId} ${label} — ${rows.length} matches, ${nullCount} null round`);
    }

    if (!allNull || CUP_COMPETITIONS.includes(comp?.name)) {
      seasonsSkipped++;
      continue;
    }

    seasonsDerived++;
    const sorted = [...rows].sort((a, b) => new Date(a.kickoff_at) - new Date(b.kickoff_at));
    const counters = new Map();
    const updates = [];

    for (const m of sorted) {
      const h = counters.get(m.home_team_id) ?? 0;
      const a = counters.get(m.away_team_id) ?? 0;
      const round = Math.max(h, a) + 1;
      counters.set(m.home_team_id, round);
      counters.set(m.away_team_id, round);
      updates.push({ id: m.id, round: `Regular Season - ${round}` });
    }

    const maxRound = Math.max(...[...counters.values()]);
    console.log(`[derive] ${label} — ${rows.length} matches, ${maxRound} rounds`);

    if (!apply) continue;

    for (const u of updates) {
      const { error } = await supabase.from('matches').update({ round: u.round }).eq('id', u.id);
      if (error) {
        console.log(`  [error] failed to update match ${u.id}: ${error.message}`);
        continue;
      }
      matchesUpdated++;
    }
  }

  console.log(`\nDone. ${seasonsDerived} season(s) derived, ${seasonsSkipped} season(s) skipped (already partially have round set).`);
  if (apply) {
    console.log(`${matchesUpdated} match(es) updated.`);
  } else if (seasonsDerived > 0) {
    console.log('Re-run with --apply to write round values.');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
