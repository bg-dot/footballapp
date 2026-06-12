// ============================================================
// Merge duplicate team rows by FIXTURE OVERLAP.
//
// Some duplicate team rows have name variants too different for
// normalizeTeamName to ever match ("Bayern Munich" vs "FC Bayern
// München", "Lyon" vs "Olympique Lyonnais", "Inter" vs "FC
// Internazionale Milano", ...). But duplicates betray themselves
// through their schedules: both rows hold a full copy of the SAME
// season — same kickoff slots, round after round.
//
// Detection (shared-opponent anchoring): if two matches in the
// same season share the SAME home team but have different away
// teams within 36h of each other, they must be the same fixture
// recorded twice — a real team never plays two different
// opponents inside 36 hours. The two away teams are therefore
// aliases (and vice versa for shared away teams). Counting these
// events across all seasons gives a near-noise-free signal: true
// duplicate pairs accumulate one count per fixture they share via
// an already-merged opponent (typically 10-60), coincidences
// essentially never happen. Pairs with count >= MIN_COOCCURRENCE
// become merge candidates, clustered via union-find.
//
// Safety:
//   - Legitimate low-game teams (play-off guests like Hamburger
//     SV, promotion/relegation opponents) never reach the
//     threshold and are left alone.
//   - Never merges two rows that BOTH have api_football_id or
//     BOTH have bsd_team_id (two real distinct clubs from the
//     same source can't be aliases of each other).
//   - Dry run by default; prints every cluster with names so it
//     can be eyeballed before --apply.
//
// Merge mechanics are the same as dedupe-teams.js: primary =
// the API-Football row, repoint matches/users/standings, copy
// missing fields after deleting the duplicate (bsd_team_id is
// UNIQUE), delete dupe row.
//
// AFTER applying, run:
//   node scripts/dedupe-matches.js --apply
//   node scripts/dedupe-bsd-duplicates.js --apply
//   node scripts/derive-rounds.js --apply
// to collapse the duplicate fixtures the merged teams now share
// and renumber rounds.
//
// Usage:
//   node scripts/merge-team-aliases.js              # dry run
//   node scripts/merge-team-aliases.js --apply      # merge + delete
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const apply = process.argv.includes('--apply');

const MIN_COOCCURRENCE = 5;
const MS_36H = 36 * 60 * 60 * 1000;

// Pairs confirmed by eyeballing the NEEDS-REVIEW clusters' edges:
// the strong within-club edges were obvious, but spurious cross-club
// edges (from scheduled fixtures sharing placeholder kickoff dates)
// chained them into unsafe clusters. First name = primary to keep.
const MANUAL_CLUSTERS = [
  ['Bologna', 'Bologna FC 1909'],
  ['Stade Brestois 29', 'Stade Brestois'],
  ['Parma', 'Parma Calcio 1913'],
  ['Lens', 'RC Lens', 'Racing Club de Lens'],
  ['Inter', 'FC Internazionale Milano'],
  ['Sporting CP', 'Sporting Clube de Portugal'],
  ['Benfica', 'Sport Lisboa e Benfica'],
  ['Rennes', 'Stade Rennais', 'Stade Rennais FC 1901'],
  ['Vfl Bochum', 'VfL Bochum 1848'],
  ['Hertha Berlin', 'Hertha BSC'],
  // World Cup: one source names the team "USA", the other "United States
  // of America" — normalizeTeamName can't match them, so bsd-sync created
  // a second row and both show up in the Group D table. Names missing
  // from the DB are filtered out, so listing all variants is safe.
  ['USA', 'United States of America', 'United States'],
];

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

function pairKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

async function mergeCluster(primary, dupes) {
  let merged = 0;
  const needs = ['country', 'logo_url', 'short_name', 'bsd_team_id', 'api_football_id'].filter((f) => primary[f] == null);

  for (const dupe of dupes) {
    await supabase.from('matches').update({ home_team_id: primary.id }).eq('home_team_id', dupe.id);
    await supabase.from('matches').update({ away_team_id: primary.id }).eq('away_team_id', dupe.id);
    await supabase.from('users').update({ favorite_team_id: primary.id }).eq('favorite_team_id', dupe.id);

    const { data: dupeStandings } = await supabase
      .from('standings')
      .select('id, season_id')
      .eq('team_id', dupe.id);
    for (const s of dupeStandings ?? []) {
      const { data: existing } = await supabase
        .from('standings')
        .select('id')
        .eq('season_id', s.season_id)
        .eq('team_id', primary.id)
        .maybeSingle();
      if (existing) {
        await supabase.from('standings').delete().eq('id', s.id);
      } else {
        await supabase.from('standings').update({ team_id: primary.id }).eq('id', s.id);
      }
    }

    const { error: delErr } = await supabase.from('teams').delete().eq('id', dupe.id);
    if (delErr) {
      console.log(`  [error] failed to delete duplicate team ${dupe.id}: ${delErr.message}`);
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
    if (Object.keys(fill).length > 0) {
      const { error } = await supabase.from('teams').update(fill).eq('id', primary.id);
      if (error) console.log(`  [error] failed to fill primary fields from "${dupe.name}": ${error.message}`);
      else Object.assign(primary, fill);
    }

    console.log(`  [merged] "${dupe.name}" -> "${primary.name}"`);
    merged++;
  }
  return merged;
}

async function main() {
  console.log('Fetching teams and matches...');
  const teams = await fetchAll('teams', 'id, name, short_name, country, logo_url, api_football_id, bsd_team_id');
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const matches = await fetchAll('matches', 'id, season_id, home_team_id, away_team_id, kickoff_at');
  console.log(`${teams.length} teams, ${matches.length} matches.\n`);

  // ── Detect: shared-opponent anchoring ───────────────────────
  // Group matches by (season, anchor team on one side); within each
  // group, two matches within 36h whose OTHER side differs reveal an
  // alias pair — a real team can't play two opponents inside 36h.
  const counts = new Map(); // pairKey -> count

  function scan(keyFn, otherFn) {
    const groups = new Map();
    for (const m of matches) {
      if (!m.kickoff_at) continue;
      const key = `${m.season_id}|${keyFn(m)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(m);
    }
    for (const ms of groups.values()) {
      if (ms.length < 2) continue;
      const sorted = [...ms].sort((a, b) => new Date(a.kickoff_at) - new Date(b.kickoff_at));
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          if (new Date(sorted[j].kickoff_at) - new Date(sorted[i].kickoff_at) > MS_36H) break;
          const x = otherFn(sorted[i]);
          const y = otherFn(sorted[j]);
          if (x === y) continue;
          const k = pairKey(x, y);
          counts.set(k, (counts.get(k) ?? 0) + 1);
        }
      }
    }
  }

  scan((m) => m.home_team_id, (m) => m.away_team_id); // shared home -> away aliases
  scan((m) => m.away_team_id, (m) => m.home_team_id); // shared away -> home aliases

  // Candidate pairs above threshold, filtered for source sanity:
  // two rows from the same source are distinct real clubs.
  const candidates = [];
  for (const [key, count] of counts.entries()) {
    if (count < MIN_COOCCURRENCE) continue;
    const [idA, idB] = key.split('|');
    const a = teamById.get(idA);
    const b = teamById.get(idB);
    if (!a || !b) continue;
    if (a.api_football_id != null && b.api_football_id != null) continue;
    if (a.bsd_team_id != null && b.bsd_team_id != null) continue;
    candidates.push({ a, b, count });
  }
  candidates.sort((x, y) => y.count - x.count);

  // ── Union-find clustering ───────────────────────────────────
  const parent = new Map();
  const find = (x) => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)));
      x = parent.get(x);
    }
    return x;
  };
  for (const { a, b } of candidates) {
    if (!parent.has(a.id)) parent.set(a.id, a.id);
    if (!parent.has(b.id)) parent.set(b.id, b.id);
    parent.set(find(a.id), find(b.id));
  }

  const clusters = new Map();
  for (const id of parent.keys()) {
    const root = find(id);
    if (!clusters.has(root)) clusters.set(root, []);
    clusters.get(root).push(teamById.get(id));
  }

  const countFor = (x, y) => counts.get(pairKey(x, y)) ?? 0;

  let merged = 0;
  let clusterNum = 0;
  let skippedClusters = 0;
  for (const rows of clusters.values()) {
    if (rows.length < 2) continue;
    clusterNum++;

    // Hard safety: a cluster with 2+ API-Football rows means transitive
    // chaining glued distinct real clubs together. Refuse it and dump the
    // contributing edges for manual review.
    const apiRows = rows.filter((t) => t.api_football_id != null);
    if (apiRows.length > 1) {
      skippedClusters++;
      console.log(`[NEEDS REVIEW — skipped] cluster contains ${apiRows.length} API-Football teams; not merging:`);
      for (const t of rows) {
        console.log(`    "${t.name}" (api=${t.api_football_id ?? 'null'}, bsd=${t.bsd_team_id ?? 'null'})`);
      }
      console.log('  contributing edges:');
      for (const { a, b, count } of candidates) {
        if (rows.some((t) => t.id === a.id) && rows.some((t) => t.id === b.id)) {
          console.log(`    "${a.name}" <-> "${b.name}" — ${count}x`);
        }
      }
      continue;
    }

    const primary =
      rows.find((t) => t.api_football_id != null) ??
      [...rows].sort(
        (a, b) => Object.values(b).filter((v) => v != null).length - Object.values(a).filter((v) => v != null).length
      )[0];
    const dupes = rows.filter((t) => t.id !== primary.id);

    console.log(`[cluster] keep "${primary.name}" (api=${primary.api_football_id ?? 'null'}, bsd=${primary.bsd_team_id ?? 'null'})`);
    for (const d of dupes) {
      console.log(`    merge "${d.name}" (api=${d.api_football_id ?? 'null'}, bsd=${d.bsd_team_id ?? 'null'}) — co-occurred ${countFor(primary.id, d.id)}x`);
    }

    if (!apply) continue;
    merged += await mergeCluster(primary, dupes);
  }

  // ── Manual clusters ─────────────────────────────────────────
  const mergedIds = new Set(); // rows deleted by the auto pass can't reappear
  for (const names of MANUAL_CLUSTERS) {
    const rows = names
      .map((n) => teams.find((t) => t.name === n))
      .filter((t) => t && !mergedIds.has(t.id));
    if (rows.length < 2) {
      console.log(`[manual] "${names[0]}" — fewer than 2 rows found, skipping (already merged?)`);
      continue;
    }
    const apiRows = rows.filter((t) => t.api_football_id != null);
    if (apiRows.length > 1) {
      console.log(`[manual] "${names[0]}" — ${apiRows.length} API rows, refusing`);
      continue;
    }
    const primary = rows[0];
    const dupes = rows.slice(1);
    clusterNum++;
    console.log(`[manual cluster] keep "${primary.name}" (api=${primary.api_football_id ?? 'null'}, bsd=${primary.bsd_team_id ?? 'null'})`);
    for (const d of dupes) {
      console.log(`    merge "${d.name}" (api=${d.api_football_id ?? 'null'}, bsd=${d.bsd_team_id ?? 'null'}) — co-occurred ${countFor(primary.id, d.id)}x`);
      mergedIds.add(d.id);
    }
    if (!apply) continue;
    merged += await mergeCluster(primary, dupes);
  }

  console.log(`\nDone. ${clusterNum} cluster(s) (${skippedClusters} skipped for review), ${merged} team row(s) merged${apply ? '' : ' (dry run)'}.`);
  if (!apply && clusterNum > 0) {
    console.log('Check the clusters above, then re-run with --apply.');
  }
  if (apply && merged > 0) {
    console.log('\nNow run, in order:');
    console.log('  node scripts/dedupe-matches.js --apply');
    console.log('  node scripts/dedupe-bsd-duplicates.js --apply');
    console.log('  node scripts/derive-rounds.js --apply');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
