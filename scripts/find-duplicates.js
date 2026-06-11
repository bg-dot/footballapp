// ============================================================
// Find duplicate matches (broad) + report round/week coverage
//
// dedupe-matches.js only merges pairs where one row has
// api_football_id and the other has bsd_event_id (an
// API-Football row + a BSD row for the same fixture). It does
// NOT catch fixtures that got synced TWICE from BSD itself
// (two rows, both with bsd_event_id set, no api_football_id,
// same season/home/away team and close kickoff times) — which
// is likely what's behind the still-duplicated matches you're
// seeing for Atletico Madrid, Bournemouth, Sunderland, etc.
//
// This script is READ-ONLY — it just reports:
//   1. All groups of >1 matches sharing the same
//      (season_id, home_team_id, away_team_id) with kickoff
//      times within 72h of each other, regardless of
//      api_football_id/bsd_event_id, so you can see exactly
//      what's duplicated and why.
//   2. Per-competition coverage of the `round` field (week #),
//      since matches with round=null can't be browsed by
//      matchweek.
//
// Usage:
//   node scripts/find-duplicates.js
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const MS_72H = 72 * 60 * 60 * 1000;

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
  console.log('Fetching teams, seasons, competitions...');
  const teams = await fetchAll('teams', 'id, name');
  const teamById = new Map(teams.map((t) => [t.id, t.name]));

  const seasons = await fetchAll('seasons', 'id, year, competition_id');
  const competitions = await fetchAll('competitions', 'id, name, slug');
  const compById = new Map(competitions.map((c) => [c.id, c]));
  const seasonById = new Map(seasons.map((s) => [s.id, s]));

  console.log('Fetching all matches...');
  const matches = await fetchAll(
    'matches',
    'id, season_id, home_team_id, away_team_id, kickoff_at, api_football_id, bsd_event_id, venue, status, round'
  );
  console.log(`${matches.length} matches total.\n`);

  // ── 1. Duplicate groups ──────────────────────────────────
  const groups = new Map();
  for (const m of matches) {
    const key = `${m.season_id}_${m.home_team_id}_${m.away_team_id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }

  let dupGroups = 0;
  let dupRows = 0;
  for (const rows of groups.values()) {
    if (rows.length < 2) continue;
    // Sort by kickoff and find clusters within 72h
    const sorted = [...rows].sort((a, b) => new Date(a.kickoff_at) - new Date(b.kickoff_at));
    const clusters = [];
    for (const m of sorted) {
      const last = clusters[clusters.length - 1];
      if (last && new Date(m.kickoff_at) - new Date(last[last.length - 1].kickoff_at) <= MS_72H) {
        last.push(m);
      } else {
        clusters.push([m]);
      }
    }
    for (const cluster of clusters) {
      if (cluster.length < 2) continue;
      dupGroups++;
      dupRows += cluster.length;
      const season = seasonById.get(cluster[0].season_id);
      const comp = season ? compById.get(season.competition_id) : null;
      const home = teamById.get(cluster[0].home_team_id) ?? '?';
      const away = teamById.get(cluster[0].away_team_id) ?? '?';
      console.log(`[dup] ${comp?.name ?? '?'} ${season?.year ?? '?'} — ${home} vs ${away}`);
      for (const m of cluster) {
        console.log(
          `    id=${m.id} kickoff=${m.kickoff_at} status=${m.status} round=${m.round ?? 'null'} ` +
          `venue=${m.venue ?? 'null'} api_football_id=${m.api_football_id ?? 'null'} bsd_event_id=${m.bsd_event_id ?? 'null'}`
        );
      }
    }
  }
  console.log(`\n${dupGroups} duplicate cluster(s) found, ${dupRows} rows involved.\n`);

  // ── 2. Round/week coverage per competition ───────────────
  const totals = new Map(); // compId -> { total, missing }
  for (const m of matches) {
    const season = seasonById.get(m.season_id);
    if (!season) continue;
    const compId = season.competition_id;
    if (!totals.has(compId)) totals.set(compId, { total: 0, missing: 0 });
    const t = totals.get(compId);
    t.total++;
    if (!m.round) t.missing++;
  }

  console.log('Round (week #) coverage by competition:');
  const rows = [...totals.entries()]
    .map(([compId, t]) => ({ name: compById.get(compId)?.name ?? compId, ...t }))
    .sort((a, b) => b.missing - a.missing);
  for (const r of rows) {
    if (r.missing === 0) continue;
    console.log(`  ${r.name}: ${r.missing}/${r.total} matches missing round (${((r.missing / r.total) * 100).toFixed(0)}%)`);
  }
  if (rows.every((r) => r.missing === 0)) {
    console.log('  All competitions have round set on every match.');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
