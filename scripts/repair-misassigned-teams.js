// ============================================================
// Repair BSD match rows whose team id was repointed to the WRONG
// club by an over-eager alias merge (merge-team-aliases.js).
//
// What happened: spurious fixture-overlap edges chained distinct
// clubs into one cluster (e.g. "Stade de Reims" was absorbed into
// Rennes), so that club's entire BSD season now hangs off the
// wrong team id. Symptoms: one team per season with ~2x games
// (Rennes, Parma, Samsunspor, Antalyaspor, Hertha), every opponent
// +2 games, zero detectable duplicates (team ids differ between
// the API copy and the misassigned BSD copy).
//
// Detection (no name matching): for each BSD-only row (no
// api_football_id) whose exact (home, away) fixture does NOT exist
// among the season's API-sourced rows, look for an API fixture
// within 48h sharing ONE side — the other side is the truth; the
// BSD row's differing team id gets repointed to it. Only applied
// when exactly one candidate fixture matches.
//
// After --apply, run: dedupe-matches.js --apply, then
// derive-rounds.js --apply, then season-team-report.js to verify.
//
// Usage:
//   node scripts/repair-misassigned-teams.js              # dry run
//   node scripts/repair-misassigned-teams.js --apply
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const apply = process.argv.includes('--apply');
const MS_48H = 48 * 60 * 60 * 1000;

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
  const teams = await fetchAll('teams', 'id, name');
  const teamName = new Map(teams.map((t) => [t.id, t.name]));

  console.log('Fetching all matches...');
  const matches = await fetchAll(
    'matches',
    'id, season_id, home_team_id, away_team_id, kickoff_at, round, status, api_football_id, bsd_event_id'
  );
  console.log(`${matches.length} matches total.\n`);

  const bySeason = new Map();
  for (const m of matches) {
    if (!bySeason.has(m.season_id)) bySeason.set(m.season_id, []);
    bySeason.get(m.season_id).push(m);
  }

  const fixes = []; // { id, field, from, to, viaApiId }
  const counts = new Map(); // "wrongName -> rightName" -> n

  for (const rows of bySeason.values()) {
    const apiRows = rows.filter((m) => m.api_football_id != null && m.kickoff_at);
    if (apiRows.length === 0) continue;
    const bsdRows = rows.filter((m) => m.api_football_id == null && m.kickoff_at);

    const exact = new Set(apiRows.map((m) => `${m.home_team_id}|${m.away_team_id}|`));
    const hasExactNear = (b) =>
      apiRows.some(
        (a) =>
          a.home_team_id === b.home_team_id &&
          a.away_team_id === b.away_team_id &&
          Math.abs(new Date(a.kickoff_at) - new Date(b.kickoff_at)) <= MS_48H
      );

    for (const b of bsdRows) {
      if (hasExactNear(b)) continue;

      // API fixtures within 48h sharing exactly one side
      const candidates = apiRows.filter((a) => {
        if (Math.abs(new Date(a.kickoff_at) - new Date(b.kickoff_at)) > MS_48H) return false;
        const sameHome = a.home_team_id === b.home_team_id;
        const sameAway = a.away_team_id === b.away_team_id;
        return (sameHome && !sameAway) || (!sameHome && sameAway);
      });
      if (candidates.length !== 1) continue;
      const a = candidates[0];

      if (a.home_team_id === b.home_team_id) {
        fixes.push({ id: b.id, field: 'away_team_id', from: b.away_team_id, to: a.away_team_id, viaApiId: a.api_football_id });
        const k = `${teamName.get(b.away_team_id)} -> ${teamName.get(a.away_team_id)}`;
        counts.set(k, (counts.get(k) ?? 0) + 1);
      } else {
        fixes.push({ id: b.id, field: 'home_team_id', from: b.home_team_id, to: a.home_team_id, viaApiId: a.api_football_id });
        const k = `${teamName.get(b.home_team_id)} -> ${teamName.get(a.home_team_id)}`;
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
  }

  console.log('Proposed repoints (wrong team -> right team, count):');
  for (const [k, n] of [...counts.entries()].sort((x, y) => y[1] - x[1])) {
    console.log(`  ${String(n).padStart(3)}x ${k}`);
  }

  if (!apply) {
    console.log(`\nDone. ${fixes.length} match row(s) would be repointed (dry run).`);
    if (fixes.length > 0) console.log('Review the list above — every line should be a known bad alias merge (Reims->. etc). Re-run with --apply.');
    return;
  }

  let updated = 0;
  for (const f of fixes) {
    const { error } = await supabase.from('matches').update({ [f.field]: f.to }).eq('id', f.id);
    if (error) {
      console.log(`  [error] match ${f.id}: ${error.message}`);
      continue;
    }
    updated++;
    if (updated % 50 === 0) console.log(`  ...${updated}/${fixes.length}`);
  }
  console.log(`\nDone. ${updated}/${fixes.length} match row(s) repointed.`);
  console.log('Now run: node scripts/dedupe-matches.js --apply');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
