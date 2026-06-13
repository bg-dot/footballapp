// ============================================================
// Duplicate player merger — consumes the report produced by
// scripts/find-duplicate-players.js and merges duplicate rows.
//
// Pairs are first grouped into clusters (union-find), since the same
// player can appear in several pairs (e.g. "P. L. Melou" +
// "Pierre Lees Melou" + "P. Lees Melou"). A cluster is SKIPPED when it
// contains two members with full (non-initial) first names that don't
// match — e.g. "B. Williams" pairing with both "Brandon Williams" and
// "Barnaby Williams" means the initial-row is already a mix of two
// real people and must not be merged.
//
// For each safe cluster, the canonical row is chosen as:
//   1. the row that already has a bsd_player_id (skip cluster if
//      several rows have different bsd_player_ids), else
//   2. the row with the most appearances, else the longest name.
// Then: player_appearances and user_player_ratings are repointed to
// the canonical row, duplicate rows are deleted, and the canonical
// row's aggregate stats are recomputed from the DB.
//
// Usage:
//   node scripts/merge-players.js --pairs=duplicate-players.json          (dry run)
//   node scripts/merge-players.js --pairs=duplicate-players.json --apply  (writes)
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const args = Object.fromEntries(process.argv.slice(2).map(a => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v ?? true];
}));
const PAIRS_FILE = args.pairs || 'duplicate-players.json';
const APPLY = !!args.apply;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withRetry(fn, retries = 4) {
  for (let attempt = 0; ; attempt++) {
    const res = await fn();
    if (!res.error) return res;
    const transient = /fetch failed|ECONNRESET|ETIMEDOUT|network/i.test(res.error.message ?? '');
    if (!transient || attempt >= retries) return res;
    const delay = 500 * 2 ** attempt;
    console.warn(`  (transient error, retrying in ${delay}ms: ${res.error.message})`);
    await sleep(delay);
  }
}

function normTokens(name) {
  return (name ?? '')
    .normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[.']/g, '')
    .split(/[\s-]+/)
    .filter(Boolean);
}

// Full (non-initial) first name, or null if the first token is an initial.
function fullFirstName(name) {
  const tokens = normTokens(name);
  if (tokens.length < 2) return null;
  return tokens[0].length > 1 ? tokens[0] : null;
}

function main_clusters(pairs) {
  // Union-find over player ids.
  const parent = new Map();
  const find = (x) => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)));
      x = parent.get(x);
    }
    return x;
  };
  const union = (a, b) => {
    if (!parent.has(a)) parent.set(a, a);
    if (!parent.has(b)) parent.set(b, b);
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  const byId = new Map();
  for (const { a, b } of pairs) {
    byId.set(a.id, a);
    byId.set(b.id, b);
    union(a.id, b.id);
  }

  const clusters = new Map();
  for (const id of byId.keys()) {
    const root = find(id);
    let arr = clusters.get(root);
    if (!arr) { arr = []; clusters.set(root, arr); }
    arr.push(byId.get(id));
  }
  return [...clusters.values()];
}

async function mergeCluster(canonical, dupes) {
  for (const dupe of dupes) {
    // Repoint appearances; on a (player_id, match_id) collision (shouldn't
    // happen — the detector vetoes shared matches — but pairs may have been
    // hand-edited), delete the duplicate's row instead.
    const { data: apps, error: appErr } = await withRetry(() => supabase
      .from('player_appearances')
      .select('match_id')
      .eq('player_id', dupe.id));
    if (appErr) throw appErr;

    for (const a of apps ?? []) {
      const { error } = await withRetry(() => supabase
        .from('player_appearances')
        .update({ player_id: canonical.id })
        .eq('player_id', dupe.id)
        .eq('match_id', a.match_id));
      if (error) {
        if (/duplicate key/.test(error.message)) {
          const { error: delErr } = await withRetry(() => supabase
            .from('player_appearances')
            .delete()
            .eq('player_id', dupe.id)
            .eq('match_id', a.match_id));
          if (delErr) throw delErr;
        } else {
          throw error;
        }
      }
    }

    // Repoint user ratings; drop the duplicate's rating if the user already
    // rated the canonical player.
    const { data: ratings, error: rErr } = await withRetry(() => supabase
      .from('user_player_ratings')
      .select('user_id')
      .eq('player_id', dupe.id));
    if (rErr) throw rErr;
    for (const r of ratings ?? []) {
      const { error } = await withRetry(() => supabase
        .from('user_player_ratings')
        .update({ player_id: canonical.id })
        .eq('player_id', dupe.id)
        .eq('user_id', r.user_id));
      if (error) {
        if (/duplicate key/.test(error.message)) {
          await withRetry(() => supabase
            .from('user_player_ratings')
            .delete()
            .eq('player_id', dupe.id)
            .eq('user_id', r.user_id));
        } else {
          throw error;
        }
      }
    }

    const { error: delPlayerErr } = await withRetry(() => supabase
      .from('players').delete().eq('id', dupe.id));
    if (delPlayerErr) throw delPlayerErr;
  }

  // Recompute canonical aggregates from the DB. Also recompute
  // current_team_id from the latest appearance — the canonical row may have
  // kept a stale team (e.g. an old club) while newer appearances merged in.
  const { data: allApps, error } = await withRetry(() => supabase
    .from('player_appearances')
    .select('goals, own_goals, yellow_card, red_card, team_id, matches(kickoff_at)')
    .eq('player_id', canonical.id));
  if (error) throw error;

  const stats = { appearances: 0, goals: 0, own_goals: 0, yellow_cards: 0, red_cards: 0, first: null, last: null };
  let latestTeamId = null, latestKo = null;
  for (const a of allApps ?? []) {
    stats.appearances++;
    stats.goals += a.goals;
    stats.own_goals += a.own_goals;
    if (a.yellow_card) stats.yellow_cards++;
    if (a.red_card) stats.red_cards++;
    const ko = a.matches?.kickoff_at;
    if (ko) {
      if (!stats.first || ko < stats.first) stats.first = ko;
      if (!stats.last || ko > stats.last) stats.last = ko;
      if (a.team_id && (!latestKo || ko > latestKo)) { latestKo = ko; latestTeamId = a.team_id; }
    }
  }

  const { error: updErr } = await withRetry(() => supabase
    .from('players')
    .update({
      appearances: stats.appearances,
      goals: stats.goals,
      own_goals: stats.own_goals,
      yellow_cards: stats.yellow_cards,
      red_cards: stats.red_cards,
      first_seen_at: stats.first,
      last_seen_at: stats.last,
      ...(latestTeamId ? { current_team_id: latestTeamId } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('id', canonical.id));
  if (updErr) throw updErr;
}

async function main() {
  const pairs = JSON.parse(readFileSync(PAIRS_FILE, 'utf8'));
  console.log(`${pairs.length} pairs loaded from ${PAIRS_FILE}`);

  const clusters = main_clusters(pairs);
  console.log(`→ ${clusters.length} clusters`);

  const safe = [];
  let skippedConflict = 0, skippedBsd = 0;
  for (const cluster of clusters) {
    // Conflict: two members with distinct full first names ("Brandon" vs
    // "Barnaby") means an initial-only row in this cluster is a mix of
    // several real people — do not merge.
    const fullNames = new Set(cluster.map(p => fullFirstName(p.name)).filter(Boolean));
    if (fullNames.size > 1) {
      console.log(`  SKIP (name conflict): ${cluster.map(p => p.name).join(' / ')}`);
      skippedConflict++;
      continue;
    }

    const withBsd = cluster.filter(p => p.bsd_player_id);
    if (new Set(withBsd.map(p => p.bsd_player_id)).size > 1) {
      console.log(`  SKIP (different bsd_player_ids): ${cluster.map(p => p.name).join(' / ')}`);
      skippedBsd++;
      continue;
    }

    const canonical = withBsd[0]
      ?? [...cluster].sort((x, y) =>
        (y.appearances ?? 0) - (x.appearances ?? 0) || y.name.length - x.name.length)[0];
    const dupes = cluster.filter(p => p.id !== canonical.id);
    safe.push({ canonical, dupes });
  }

  console.log(`→ ${safe.length} mergeable clusters, ${skippedConflict} skipped (name conflict), ${skippedBsd} skipped (bsd conflict)`);

  if (!APPLY) {
    console.log('\nDRY RUN — nothing written. Planned merges:');
    for (const { canonical, dupes } of safe) {
      console.log(`  ${dupes.map(d => `"${d.name}" (${d.appearances})`).join(' + ')} → "${canonical.name}" (${canonical.appearances}${canonical.bsd_player_id ? `, bsd=${canonical.bsd_player_id}` : ''})`);
    }
    console.log('\nRe-run with --apply to perform the merge.');
    return;
  }

  let done = 0;
  for (const { canonical, dupes } of safe) {
    await mergeCluster(canonical, dupes);
    done++;
    console.log(`  … merged ${done}/${safe.length}: ${dupes.map(d => d.name).join(' + ')} → ${canonical.name}`);
  }
  console.log(`Done. ${done} clusters merged.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
