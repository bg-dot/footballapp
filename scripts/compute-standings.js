// ============================================================
// Compute league standings from match results.
//
// sync.js --mode=standings only covers competitions API-Football
// serves on the current plan. Leagues imported via BSD
// (Championship, Brasileirão, Saudi Pro League, Belgian Pro
// League, older seasons, ...) have no standings rows at all, so
// league pages show "No standings data yet".
//
// This script computes standings from finished matches (3 pts win
// / 1 pt draw, ordered by points, goal difference, goals for) for
// every LEAGUE season that currently has NO standings rows.
// Seasons that already have standings (API-synced) are left
// untouched, and cup competitions are skipped (group/knockout
// tables don't reduce to a single league table).
//
// Usage:
//   node scripts/compute-standings.js              # dry run
//   node scripts/compute-standings.js --apply      # write standings
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const apply = process.argv.includes('--apply');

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

function computeTable(matches) {
  const table = new Map(); // team_id -> stats
  const ensure = (id) => {
    if (!table.has(id)) {
      table.set(id, { played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, points: 0, results: [] });
    }
    return table.get(id);
  };

  const sorted = [...matches].sort((a, b) => new Date(a.kickoff_at) - new Date(b.kickoff_at));
  for (const m of sorted) {
    if (m.home_score == null || m.away_score == null) continue;
    const home = ensure(m.home_team_id);
    const away = ensure(m.away_team_id);
    home.played++; away.played++;
    home.goals_for += m.home_score; home.goals_against += m.away_score;
    away.goals_for += m.away_score; away.goals_against += m.home_score;
    if (m.home_score > m.away_score) {
      home.won++; home.points += 3; home.results.push('W');
      away.lost++; away.results.push('L');
    } else if (m.home_score < m.away_score) {
      away.won++; away.points += 3; away.results.push('W');
      home.lost++; home.results.push('L');
    } else {
      home.drawn++; home.points++; home.results.push('D');
      away.drawn++; away.points++; away.results.push('D');
    }
  }

  return [...table.entries()]
    .map(([team_id, s]) => ({
      team_id,
      ...s,
      goal_difference: s.goals_for - s.goals_against,
      form: s.results.slice(-5).join(''),
    }))
    .sort((a, b) => b.points - a.points || b.goal_difference - a.goal_difference || b.goals_for - a.goals_for)
    .map((row, i) => ({ ...row, position: i + 1 }));
}

async function main() {
  console.log('Fetching seasons, competitions, existing standings...');
  const seasons = await fetchAll('seasons', 'id, year, competition_id');
  const competitions = await fetchAll('competitions', 'id, name');
  const compById = new Map(competitions.map((c) => [c.id, c]));

  const existing = await fetchAll('standings', 'season_id, team_id, played, points');
  const standingsCount = new Map();
  const standingsRows = new Map(); // season_id -> rows
  for (const s of existing) {
    standingsCount.set(s.season_id, (standingsCount.get(s.season_id) ?? 0) + 1);
    if (!standingsRows.has(s.season_id)) standingsRows.set(s.season_id, []);
    standingsRows.get(s.season_id).push(s);
  }

  console.log('Fetching all matches...');
  const matches = await fetchAll('matches', 'id, season_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, round');

  // Per-team finished match counts across ALL rounds (incl. play-offs) —
  // used to spot corrupt standings rows where one row aggregates two
  // clubs (BSD does this for some seasons: played=76 in a 38-game league).
  const finishedCount = new Map(); // season_id -> Map(team_id -> n), all rounds
  const regularCount = new Map(); // season_id -> Map(team_id -> n), Regular Season only
  for (const m of matches) {
    if (m.status !== 'finished') continue;
    if (!finishedCount.has(m.season_id)) finishedCount.set(m.season_id, new Map());
    const c = finishedCount.get(m.season_id);
    c.set(m.home_team_id, (c.get(m.home_team_id) ?? 0) + 1);
    c.set(m.away_team_id, (c.get(m.away_team_id) ?? 0) + 1);
    if (m.round?.startsWith('Regular Season')) {
      if (!regularCount.has(m.season_id)) regularCount.set(m.season_id, new Map());
      const r = regularCount.get(m.season_id);
      r.set(m.home_team_id, (r.get(m.home_team_id) ?? 0) + 1);
      r.set(m.away_team_id, (r.get(m.away_team_id) ?? 0) + 1);
    }
  }

  // Only count regular-season matches — seasons can carry extra
  // matches (cup ties, play-offs) that would corrupt the table.
  const bySeason = new Map();
  for (const m of matches) {
    if (m.status !== 'finished') continue;
    if (!m.round?.startsWith('Regular Season')) continue;
    if (!bySeason.has(m.season_id)) bySeason.set(m.season_id, []);
    bySeason.get(m.season_id).push(m);
  }

  let computed = 0;
  let rowsWritten = 0;

  for (const season of seasons) {
    const comp = compById.get(season.competition_id);
    const label = `${comp?.name ?? '?'} ${season.year}`;
    if (CUP_COMPETITIONS.includes(comp?.name)) continue;

    const finished = bySeason.get(season.id) ?? [];
    if (finished.length === 0) continue;

    const table = computeTable(finished);
    if (table.length === 0) continue;

    // Skip seasons that already have a COMPLETE standings table
    // (API/BSD-synced). Incomplete ones (e.g. a broken BSD table
    // missing teams) are recomputed and overwritten.
    const existingRows = standingsCount.get(season.id) ?? 0;

    // A standings row whose `played` exceeds that team's actual finished
    // match count (or whose points are impossible) is corrupt — e.g. a
    // BSD merged-team row like "Stade Rennais" played=76 pts=119.
    // A row is corrupt or stale when its `played` matches NEITHER the
    // team's regular-season finished count NOR its all-rounds count
    // (the latter covers leagues whose official table includes
    // play-offs, e.g. Belgian Pro League). Catches both merged-team
    // rows (played=76) and stale BSD snapshots missing final rounds
    // (La Liga 24/25 frozen at 3 points short).
    const perTeam = finishedCount.get(season.id) ?? new Map();
    const perTeamReg = regularCount.get(season.id) ?? new Map();
    const corrupt = (standingsRows.get(season.id) ?? []).filter(
      (r) =>
        r.points > r.played * 3 ||
        (r.played !== (perTeamReg.get(r.team_id) ?? 0) && r.played !== (perTeam.get(r.team_id) ?? 0))
    );

    if (existingRows >= table.length && corrupt.length === 0) continue;
    if (corrupt.length > 0) {
      console.log(`[repair] ${label} — ${corrupt.length} corrupt standings row(s) (played/points impossible vs match data); recomputing`);
    } else if (existingRows > 0) {
      console.log(`[repair] ${label} — existing standings have ${existingRows} rows but ${table.length} teams played; recomputing`);
    }

    computed++;
    console.log(`[compute] ${label} — ${table.length} teams from ${finished.length} finished matches (leader: position 1 with ${table[0].points} pts)`);

    if (!apply) continue;

    // Repairs replace the whole table — drop existing rows first so a
    // stale row (e.g. for a team only present in the corrupt version)
    // can't survive the upsert.
    if (existingRows > 0) {
      const { error: delErr } = await supabase.from('standings').delete().eq('season_id', season.id);
      if (delErr) {
        console.log(`  [error] failed to clear old standings for ${label}: ${delErr.message}`);
        continue;
      }
    }

    const rows = table.map((r) => ({
      season_id: season.id,
      team_id: r.team_id,
      position: r.position,
      played: r.played,
      won: r.won,
      drawn: r.drawn,
      lost: r.lost,
      goals_for: r.goals_for,
      goals_against: r.goals_against,
      goal_difference: r.goal_difference,
      points: r.points,
      form: r.form,
      updated_at: new Date().toISOString(),
    }));
    const { error } = await supabase.from('standings').upsert(rows, { onConflict: 'season_id,team_id' });
    if (error) {
      console.log(`  [error] failed to write standings for ${label}: ${error.message}`);
      continue;
    }
    rowsWritten += rows.length;
  }

  console.log(`\nDone. ${computed} season(s) computed${apply ? `, ${rowsWritten} standings rows written` : ''}.`);
  if (!apply && computed > 0) console.log('Re-run with --apply to write standings.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
