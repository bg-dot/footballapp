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

// Cup fixtures share opponents across many same-night matches and our
// API coverage of cups is partial, so the unique-candidate logic
// misfires there (Inter -> Benfica, Scotland -> Poland, ...). Leagues only.
const CUP_COMPETITIONS = ['UEFA Champions League', 'UEFA Europa League', 'UEFA Conference League', 'FIFA World Cup'];

// Repoints are only applied for (wrong -> right) pairs seen at least
// this many times — singletons are usually postponement artifacts...
const MIN_PAIR_COUNT = 5;
// ...except known-good strays:
const ALLOW_PAIRS = ['Stade de Reims -> Reims'];

// Same club under two team rows the name normalizer can't match.
// Merged outright (matches, favorites, standings repointed; dupe row
// deleted) before the repoint analysis. First name = row to keep.
const MERGE_TEAMS = [['Espanyol', 'RCD Espanyol de Barcelona']];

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

async function mergeTeamRows(primary, dupe) {
  console.log(`[team-merge] "${dupe.name}" (${dupe.id}) -> "${primary.name}" (${primary.id})`);
  if (!apply) return;
  for (const field of ['home_team_id', 'away_team_id']) {
    const { error } = await supabase.from('matches').update({ [field]: primary.id }).eq(field, dupe.id);
    if (error) throw new Error(`matches.${field}: ${error.message}`);
  }
  await supabase.from('users').update({ favorite_team_id: primary.id }).eq('favorite_team_id', dupe.id);
  // standings: drop dupe rows where primary already has one for the season
  const { data: dupeStandings } = await supabase.from('standings').select('id, season_id').eq('team_id', dupe.id);
  for (const row of dupeStandings ?? []) {
    const { data: existing } = await supabase
      .from('standings').select('id').eq('team_id', primary.id).eq('season_id', row.season_id).maybeSingle();
    if (existing) await supabase.from('standings').delete().eq('id', row.id);
    else await supabase.from('standings').update({ team_id: primary.id }).eq('id', row.id);
  }
  const { error: delErr } = await supabase.from('teams').delete().eq('id', dupe.id);
  if (delErr) throw new Error(`teams delete: ${delErr.message}`);
}

async function main() {
  const teams = await fetchAll('teams', 'id, name');
  const teamName = new Map(teams.map((t) => [t.id, t.name]));

  const seasons = await fetchAll('seasons', 'id, competition_id');
  const competitions = await fetchAll('competitions', 'id, name');
  const compById = new Map(competitions.map((c) => [c.id, c]));
  const cupSeasonIds = new Set(
    seasons.filter((s) => CUP_COMPETITIONS.includes(compById.get(s.competition_id)?.name)).map((s) => s.id)
  );

  // Merge duplicate team rows first (in DB when --apply, and in the
  // in-memory team map either way so the analysis below sees one club).
  const mergedInto = new Map(); // dupe id -> primary id
  for (const [primaryName, ...dupeNames] of MERGE_TEAMS) {
    const primary = teams.find((t) => t.name === primaryName);
    for (const dn of dupeNames) {
      const dupe = teams.find((t) => t.name === dn);
      if (!primary || !dupe) continue;
      await mergeTeamRows(primary, dupe);
      mergedInto.set(dupe.id, primary.id);
    }
  }

  console.log('Fetching all matches...');
  const matches = await fetchAll(
    'matches',
    'id, season_id, home_team_id, away_team_id, kickoff_at, round, status, api_football_id, bsd_event_id'
  );
  console.log(`${matches.length} matches total.\n`);

  const bySeason = new Map();
  for (const m of matches) {
    if (cupSeasonIds.has(m.season_id)) continue;
    if (mergedInto.has(m.home_team_id)) m.home_team_id = mergedInto.get(m.home_team_id);
    if (mergedInto.has(m.away_team_id)) m.away_team_id = mergedInto.get(m.away_team_id);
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

      // API fixtures within 48h sharing exactly one side. Only UNPAIRED
      // API rows (no bsd_event_id) can be the true identity of a stray
      // BSD row — an API fixture that already has its BSD twin is
      // accounted for. This disambiguates rounds where both the phantom's
      // real fixture and the wrong team's own fixture fall in the window.
      const candidates = apiRows.filter((a) => {
        if (a.bsd_event_id != null) return false;
        if (Math.abs(new Date(a.kickoff_at) - new Date(b.kickoff_at)) > MS_48H) return false;
        const sameHome = a.home_team_id === b.home_team_id;
        const sameAway = a.away_team_id === b.away_team_id;
        return (sameHome && !sameAway) || (!sameHome && sameAway);
      });
      if (candidates.length !== 1) continue;
      const a = candidates[0];

      const field = a.home_team_id === b.home_team_id ? 'away_team_id' : 'home_team_id';
      const from = b[field];
      const to = a[field];
      const pair = `${teamName.get(from)} -> ${teamName.get(to)}`;
      fixes.push({ id: b.id, field, from, to, pair });
      counts.set(pair, (counts.get(pair) ?? 0) + 1);
    }
  }

  const accepted = new Set(
    [...counts.keys()].filter((k) => counts.get(k) >= MIN_PAIR_COUNT || ALLOW_PAIRS.includes(k))
  );

  console.log('Proposed repoints (wrong team -> right team, count):');
  for (const [k, n] of [...counts.entries()].sort((x, y) => y[1] - x[1])) {
    console.log(`  ${String(n).padStart(3)}x ${k}${accepted.has(k) ? '' : '  [skipped: below confidence threshold]'}`);
  }

  const toApply = fixes.filter((f) => accepted.has(f.pair));

  if (!apply) {
    console.log(`\nDone. ${toApply.length} match row(s) would be repointed (dry run), ${fixes.length - toApply.length} skipped.`);
    if (toApply.length > 0) console.log('Review the list above — every accepted line should be a known bad alias merge. Re-run with --apply.');
    return;
  }

  let updated = 0;
  for (const f of toApply) {
    const { error } = await supabase.from('matches').update({ [f.field]: f.to }).eq('id', f.id);
    if (error) {
      console.log(`  [error] match ${f.id}: ${error.message}`);
      continue;
    }
    updated++;
    if (updated % 50 === 0) console.log(`  ...${updated}/${toApply.length}`);
  }
  console.log(`\nDone. ${updated}/${toApply.length} match row(s) repointed.`);
  console.log('Now run: node scripts/dedupe-matches.js --apply');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
