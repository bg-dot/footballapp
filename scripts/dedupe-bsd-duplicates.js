// ============================================================
// Dedupe BSD-only duplicate matches
//
// scripts/dedupe-matches.js only merges pairs where one row has
// api_football_id (the original API-Football row) and the other
// has bsd_event_id only. It doesn't catch fixtures that were
// synced TWICE from BSD itself — two rows, both with a
// (different) bsd_event_id set, no api_football_id, same
// season/home/away team, kickoff times within 72h of each
// other. scripts/find-duplicates.js found 30 such clusters
// (62 rows) — e.g. Brasileirão 2025 Corinthians fixtures synced
// under two different bsd_event_id ranges.
//
// For each cluster:
//   - Primary = the row with the most non-null fields among
//     {venue, round, home_score, away_score} (ties broken by
//     lowest bsd_event_id, for determinism).
//   - Each other row in the cluster is merged into primary and
//     deleted (bsd_match_data moved across; missing primary
//     fields filled from the dupe).
//   - Rows with dependent data (predictions, ratings, etc. —
//     same DEPENDENT_TABLES list as dedupe-matches.js) are
//     skipped for manual review.
//
// Usage:
//   node scripts/dedupe-bsd-duplicates.js              # dry run
//   node scripts/dedupe-bsd-duplicates.js --apply      # merge + delete
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const apply = process.argv.includes('--apply');

const DEPENDENT_TABLES = [
  'match_predictions',
  'user_match_logs',
  'user_match_ratings',
  'user_match_likes',
  'user_predictions',
  'comments',
  'notifications',
  'match_statistics',
  'match_rating_summary',
  'match_watch_summary',
  'match_comment_summary',
  'list_matches',
  'live_match_state',
  'standings_match_stats',
];

const MS_72H = 72 * 60 * 60 * 1000;

async function fetchAllMatches() {
  const rows = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('matches')
      .select('id, season_id, home_team_id, away_team_id, kickoff_at, api_football_id, bsd_event_id, venue, status, home_score, away_score, round')
      .range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows;
}

async function findDependents(matchIds) {
  const result = new Map();
  const CHUNK = 500;
  for (const table of DEPENDENT_TABLES) {
    for (let i = 0; i < matchIds.length; i += CHUNK) {
      const chunk = matchIds.slice(i, i + CHUNK);
      const { data, error } = await supabase
        .from(table)
        .select('match_id')
        .in('match_id', chunk);
      if (error) break;
      for (const row of data) {
        if (!result.has(row.match_id)) result.set(row.match_id, []);
        result.get(row.match_id).push(table);
      }
    }
  }
  return result;
}

function completeness(m) {
  return ['venue', 'round', 'home_score', 'away_score'].filter((f) => m[f] != null).length;
}

async function main() {
  console.log('Fetching all matches...');
  const matches = await fetchAllMatches();
  console.log(`${matches.length} matches total.`);

  const groups = new Map();
  for (const m of matches) {
    const key = `${m.season_id}_${m.home_team_id}_${m.away_team_id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }

  // Build clusters: BSD-only rows (bsd_event_id set, api_football_id null)
  // within 72h of each other, in groups with >1 row.
  const clusters = [];
  for (const rows of groups.values()) {
    if (rows.length < 2) continue;
    const bsdOnly = rows.filter((m) => m.bsd_event_id != null && m.api_football_id == null);
    if (bsdOnly.length < 2) continue;
    const sorted = [...bsdOnly].sort((a, b) => new Date(a.kickoff_at) - new Date(b.kickoff_at));
    let cluster = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
      if (new Date(sorted[i].kickoff_at) - new Date(cluster[cluster.length - 1].kickoff_at) <= MS_72H) {
        cluster.push(sorted[i]);
      } else {
        if (cluster.length > 1) clusters.push(cluster);
        cluster = [sorted[i]];
      }
    }
    if (cluster.length > 1) clusters.push(cluster);
  }

  console.log(`${clusters.length} duplicate cluster(s) found. Checking for dependent rows...`);

  const allDupeIds = clusters.flatMap((c) => {
    const sorted = [...c].sort((a, b) => completeness(b) - completeness(a) || a.bsd_event_id - b.bsd_event_id);
    return sorted.slice(1).map((m) => m.id);
  });
  const dependents = await findDependents(allDupeIds);

  let merged = 0;
  let skipped = 0;

  for (const cluster of clusters) {
    const sorted = [...cluster].sort((a, b) => completeness(b) - completeness(a) || a.bsd_event_id - b.bsd_event_id);
    const primary = sorted[0];
    const dupes = sorted.slice(1);

    const needs = ['venue', 'round', 'home_score', 'away_score'].filter((f) => primary[f] == null);

    for (const dupe of dupes) {
      const deps = dependents.get(dupe.id);
      if (deps) {
        console.log(`[skip] duplicate=${dupe.id} (bsd_event_id=${dupe.bsd_event_id}) has dependent rows in: ${deps.join(', ')} — needs manual review`);
        skipped++;
        continue;
      }

      if (!apply) {
        console.log(`[pair] primary=${primary.id} (bsd_event_id=${primary.bsd_event_id}) <-> duplicate=${dupe.id} (bsd_event_id=${dupe.bsd_event_id}) — would merge`);
        continue;
      }

      const { data: primaryBsd, error: primaryBsdErr } = await supabase
        .from('bsd_match_data')
        .select('match_id')
        .eq('match_id', primary.id)
        .maybeSingle();
      if (primaryBsdErr) {
        console.log(`  [error] failed to check primary bsd_match_data: ${primaryBsdErr.message}`);
        continue;
      }

      if (primaryBsd) {
        // Primary already has its own bsd_match_data row; just drop the dupe's.
        const { error: delBsdErr } = await supabase.from('bsd_match_data').delete().eq('match_id', dupe.id);
        if (delBsdErr) {
          console.log(`  [error] failed to delete duplicate bsd_match_data: ${delBsdErr.message}`);
          continue;
        }
      } else {
        const { error: bsdErr } = await supabase
          .from('bsd_match_data')
          .update({ match_id: primary.id })
          .eq('match_id', dupe.id);
        if (bsdErr) {
          console.log(`  [error] failed to move bsd_match_data: ${bsdErr.message}`);
          continue;
        }
      }

      const { error: delErr } = await supabase.from('matches').delete().eq('id', dupe.id);
      if (delErr) {
        console.log(`  [error] failed to delete duplicate: ${delErr.message}`);
        continue;
      }

      const fill = {};
      for (let i = needs.length - 1; i >= 0; i--) {
        const field = needs[i];
        if (dupe[field] != null) {
          fill[field] = dupe[field];
          needs.splice(i, 1);
        }
      }
      if (primary.status === 'scheduled' && dupe.status && dupe.status !== 'scheduled') fill.status = dupe.status;

      if (Object.keys(fill).length > 0) {
        const { error } = await supabase.from('matches').update(fill).eq('id', primary.id);
        if (error) console.log(`  [error] failed to fill primary fields: ${error.message}`);
        else Object.assign(primary, fill);
      }

      console.log(`[merged] primary=${primary.id} <- duplicate=${dupe.id}`);
      merged++;
    }
  }

  console.log(`\nDone. ${clusters.length} cluster(s), ${merged} merged, ${skipped} skipped (dependent rows).`);
  if (!apply && clusters.length > 0) {
    console.log('Re-run with --apply to perform the merge.');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
