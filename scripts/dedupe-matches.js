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
const inspectNoPair = process.argv.includes('--inspect-nopair');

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

// One bulk pass instead of one query per duplicate: for each dependent
// table, find which of the candidate match ids have at least one row.
// Returns a Map<matchId, string[]> of table names with dependent rows.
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
      if (error) break; // table may not exist in this project — skip it
      for (const row of data) {
        if (!result.has(row.match_id)) result.set(row.match_id, []);
        result.get(row.match_id).push(table);
      }
    }
  }
  return result;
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

  let skippedNoPair = 0;

  // Pass 1: find all candidate pairs (no network calls)
  const pairs = [];
  for (const rows of groups.values()) {
    if (rows.length < 2) continue;

    const primaries = rows.filter((r) => r.api_football_id != null);
    const dupes = rows.filter((r) => r.api_football_id == null && r.bsd_event_id != null);
    if (primaries.length === 0 || dupes.length === 0) {
      if (rows.length > 1) {
        skippedNoPair++;
        if (inspectNoPair) {
          console.log(`\n[no-pair group] season=${rows[0].season_id} home=${rows[0].home_team_id} away=${rows[0].away_team_id}`);
          for (const r of rows) {
            console.log(
              `    id=${r.id} kickoff=${r.kickoff_at} status=${r.status} round=${JSON.stringify(r.round)} ` +
              `api_football_id=${r.api_football_id ?? 'null'} bsd_event_id=${r.bsd_event_id ?? 'null'}`
            );
          }
        }
      }
      continue;
    }

    for (const dupe of dupes) {
      // pick the closest-in-time primary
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
      pairs.push({ best, dupe, bestDiff });
    }
  }

  console.log(`${pairs.length} candidate duplicate pairs found. Checking for dependent rows...`);

  // Pass 2: bulk-check which duplicates have dependent rows elsewhere
  const dependents = await findDependents(pairs.map((p) => p.dupe.id));

  let pairsFound = 0;
  let merged = 0;
  let skippedDependents = 0;

  for (const { best, dupe, bestDiff } of pairs) {
    pairsFound++;
    const deps = dependents.get(dupe.id);
    if (deps) {
      console.log(
        `[skip] duplicate=${dupe.id} (bsd_event_id=${dupe.bsd_event_id}) has dependent rows in: ${deps.join(', ')} — needs manual review`
      );
      skippedDependents++;
      continue;
    }

    if (!apply) {
      console.log(
        `[pair] primary=${best.id} (api_football_id=${best.api_football_id}, venue=${best.venue ?? 'null'}) ` +
        `<-> duplicate=${dupe.id} (bsd_event_id=${dupe.bsd_event_id}), kickoff diff=${(bestDiff / 3600000).toFixed(1)}h — would merge`
      );
      continue;
    }

    // 1. Move bsd_match_data row (if any) to the primary match. If the
    // primary already has one (bsd_match_data.match_id is UNIQUE), drop
    // the duplicate's row instead of colliding.
    const { data: primaryBsdData } = await supabase
      .from('bsd_match_data')
      .select('match_id')
      .eq('match_id', best.id)
      .maybeSingle();
    if (primaryBsdData) {
      const { error: delBsdErr } = await supabase.from('bsd_match_data').delete().eq('match_id', dupe.id);
      if (delBsdErr) {
        console.log(`  [error] failed to delete duplicate bsd_match_data: ${delBsdErr.message}`);
        continue;
      }
    } else {
      const { error: bsdErr } = await supabase
        .from('bsd_match_data')
        .update({ match_id: best.id })
        .eq('match_id', dupe.id);
      if (bsdErr) {
        console.log(`  [error] failed to move bsd_match_data: ${bsdErr.message}`);
        continue;
      }
    }

    // 2. Delete the duplicate first — bsd_event_id is UNIQUE, so it must be
    // freed up before the primary row can take it over.
    const { error: delErr } = await supabase.from('matches').delete().eq('id', dupe.id);
    if (delErr) {
      console.log(`  [error] failed to delete duplicate: ${delErr.message}`);
      continue;
    }

    // 3. Merge fields into primary
    const update = { bsd_event_id: dupe.bsd_event_id };
    // sync-fd.js (football-data.org) stamps every UCL/UEL match with
    // "Matchday 1" regardless of its real matchday — BSD's round (now
    // backfilled by bsd-rounds.js) is the trustworthy one for these.
    const bestRoundIsPlaceholder = best.round === 'Matchday 1';
    if ((best.round == null || best.round === '' || bestRoundIsPlaceholder) && dupe.round) {
      update.round = dupe.round;
    }
    if (best.home_score == null && dupe.home_score != null) update.home_score = dupe.home_score;
    if (best.away_score == null && dupe.away_score != null) update.away_score = dupe.away_score;
    if (best.status === 'scheduled' && dupe.status && dupe.status !== 'scheduled') update.status = dupe.status;

    const { error: updErr } = await supabase.from('matches').update(update).eq('id', best.id);
    if (updErr) {
      console.log(`  [error] failed to update primary: ${updErr.message}`);
      continue;
    }

    console.log(`[merged] primary=${best.id} <- duplicate=${dupe.id}`);
    merged++;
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
