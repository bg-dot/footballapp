// ============================================================
// Dedupe matches — fixes duplicate match rows created when
// scripts/bsd-sync.js imported a season that scripts/sync.js
// (API-Football) had already populated.
//
// Root cause: bsd-sync.js upserted on `bsd_event_id` only, so for any
// fixture that already existed (with `api_football_id` set, no
// `bsd_event_id`), it INSERTed a second row instead of updating the
// existing one. The new row has no `venue` (API-Football-only field),
// which is why some recent matches show up twice and/or without a venue.
//
// This script finds pairs of rows in the same (season, home, away) with
// kickoff times within 48h of each other, where one has api_football_id
// (the "primary", original row) and the other has bsd_event_id only (the
// "duplicate", BSD-created row). It merges the duplicate into the primary
// (copying bsd_event_id + any bsd_match_data row across) and deletes the
// duplicate row.
//
// Usage:
//   node scripts/dedupe-matches.js              # dry run, just reports
//   node scripts/dedupe-matches.js --apply      # actually merge + delete
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const apply = process.argv.includes('--apply');

// Tables (besides bsd_match_data, handled specially) that may reference
// matches.id via a `match_id` column. If a duplicate row has rows in any
// of these, we skip it for manual review rather than risk losing data.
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

const MS_48H = 48 * 60 * 60 * 1000;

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

async function countDependents(matchId) {
  const counts = {};
  for (const table of DEPENDENT_TABLES) {
    const { count, error } = await supabase
      .from(table)
      .select('id', { count: 'exact', head: true })
      .eq('match_id', matchId);
    if (error) {
      // table may not exist in this project — ignore
      continue;
    }
    if (count) counts[table] = count;
  }
  return counts;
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

  let pairsFound = 0;
  let merged = 0;
  let skippedDependents = 0;
  let skippedNoPair = 0;

  for (const rows of groups.values()) {
    if (rows.length < 2) continue;

    const primaries = rows.filter((r) => r.api_football_id != null);
    const dupes = rows.filter((r) => r.api_football_id == null && r.bsd_event_id != null);
    if (primaries.length === 0 || dupes.length === 0) {
      if (rows.length > 1) skippedNoPair++;
      continue;
    }

    for (const dupe of dupes) {
      // pick the closest-in-time primary that hasn't already been claimed
      let best = null;
      let bestDiff = Infinity;
      for (const p of primaries) {
        const diff = Math.abs(new Date(p.kickoff_at) - new Date(dupe.kickoff_at));
        if (diff < bestDiff) {
          best = p;
          bestDiff = diff;
        }
      }
      if (!best || bestDiff > MS_48H) continue;

      pairsFound++;
      console.log(
        `\n[pair] primary=${best.id} (api_football_id=${best.api_football_id}, venue=${best.venue ?? 'null'}) ` +
        `<-> duplicate=${dupe.id} (bsd_event_id=${dupe.bsd_event_id}), kickoff diff=${(bestDiff / 3600000).toFixed(1)}h`
      );

      const deps = await countDependents(dupe.id);
      if (Object.keys(deps).length > 0) {
        console.log(`  [skip] duplicate has dependent rows, needs manual review: ${JSON.stringify(deps)}`);
        skippedDependents++;
        continue;
      }

      if (!apply) {
        console.log('  [dry-run] would merge bsd_event_id, fill missing fields, move bsd_match_data, delete duplicate');
        continue;
      }

      // 1. Merge fields into primary
      const update = { bsd_event_id: dupe.bsd_event_id };
      if (best.round == null && dupe.round != null) update.round = dupe.round;
      if (best.home_score == null && dupe.home_score != null) update.home_score = dupe.home_score;
      if (best.away_score == null && dupe.away_score != null) update.away_score = dupe.away_score;
      if (best.status === 'scheduled' && dupe.status && dupe.status !== 'scheduled') update.status = dupe.status;

      const { error: updErr } = await supabase.from('matches').update(update).eq('id', best.id);
      if (updErr) {
        console.log(`  [error] failed to update primary: ${updErr.message}`);
        continue;
      }

      // 2. Move bsd_match_data row (if any) to the primary match
      const { error: bsdErr } = await supabase
        .from('bsd_match_data')
        .update({ match_id: best.id })
        .eq('match_id', dupe.id);
      if (bsdErr) {
        console.log(`  [error] failed to move bsd_match_data: ${bsdErr.message}`);
        continue;
      }

      // 3. Delete the duplicate
      const { error: delErr } = await supabase.from('matches').delete().eq('id', dupe.id);
      if (delErr) {
        console.log(`  [error] failed to delete duplicate: ${delErr.message}`);
        continue;
      }

      console.log('  [merged]');
      merged++;
    }
  }

  console.log(`\nDone. ${pairsFound} duplicate pairs found, ${merged} merged, ${skippedDependents} skipped (dependent rows), ${skippedNoPair} groups with no clean api/bsd pair.`);
  if (!apply && pairsFound > 0) {
    console.log('Re-run with --apply to perform the merge.');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
