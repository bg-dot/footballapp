// ============================================================
// Fill missing matchweek (`round`) values.
//
// Two strategies:
//
// 1. Anchored fill (seasons with SOME rounds already set):
//    Existing official round values define date windows (min/max
//    kickoff per round). Each match missing a round is assigned
//    the round whose window contains its kickoff (or the nearest
//    window). Works for both leagues ("Regular Season - 12") and
//    cups ("Round of 16", "Group Stage - 3", ...) since the label
//    is copied verbatim from the anchors.
//
// 2. Gap-fill derivation (seasons with NO rounds at all, plus the
//    seasons previously derived with the old inflated counter —
//    listed in REDERIVE_SEASON_IDS):
//    Matches are processed chronologically; each match gets the
//    SMALLEST round number not yet used by either team. In an
//    undisturbed round-robin this reproduces official week numbers
//    exactly, and a postponed match naturally falls into the round
//    both teams skipped — so the max round stays at 2*(teams-1)
//    instead of inflating past it. Matches that still overflow the
//    theoretical round count (e.g. Championship play-offs) are
//    labeled "Play-offs" instead of a bogus week number.
//
// Usage:
//   node scripts/derive-rounds.js              # dry run
//   node scripts/derive-rounds.js --apply      # write round values
//   node scripts/derive-rounds.js --debug      # per-season detail
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const apply = process.argv.includes('--apply');
const debug = process.argv.includes('--debug');

// Seasons whose rounds were derived by the old inflated algorithm
// ("Regular Season - 53" etc.) — cleared and re-derived from scratch.
const REDERIVE_SEASON_IDS = new Set([
  'a50021f1-6c92-4a3b-8d37-04d7c219cfdb', // Brasileirão Série A 2025
  '9dbec36d-c382-45c4-8eea-c9f19133f336', // Süper Lig 2025
  'b8ff7cbf-ea9e-47fc-8056-1165772ae6b7', // Liga Portugal 2021
  '008fbc0c-e05c-4c12-926f-66376223ce49', // Brasileirão Série A 2024
  'dfb140d9-5218-43ae-9636-edc87c9626bd', // Saudi Pro League 2025
  'e295b6cd-a436-4fb3-9442-150d0e0d011c', // Championship 2024
  'b4138429-4a85-424a-bc99-50551bc4bb36', // Championship 2023
  '735e9901-e6fc-4584-99f0-6516fe6db677', // Championship 2022
]);

// Cup-format competitions (group + knockout) can be anchored-filled
// from existing official round labels, but must never be gap-fill
// derived — round-robin week numbers make no sense for them.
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

const hasRound = (m) => m.round != null && m.round !== '';

// ── Strategy 1: anchored fill ────────────────────────────────
function anchoredFill(rows) {
  const windows = new Map(); // round label -> { min, max }
  for (const m of rows) {
    if (!hasRound(m)) continue;
    const t = new Date(m.kickoff_at).getTime();
    const w = windows.get(m.round);
    if (!w) windows.set(m.round, { min: t, max: t });
    else {
      w.min = Math.min(w.min, t);
      w.max = Math.max(w.max, t);
    }
  }
  if (windows.size === 0) return [];

  const updates = [];
  for (const m of rows) {
    if (hasRound(m)) continue;
    const t = new Date(m.kickoff_at).getTime();
    let best = null;
    let bestDist = Infinity;
    for (const [label, w] of windows.entries()) {
      const dist = t < w.min ? w.min - t : t > w.max ? t - w.max : 0;
      if (dist < bestDist) {
        bestDist = dist;
        best = label;
      }
    }
    updates.push({ id: m.id, round: best });
  }
  return updates;
}

// ── Strategy 2: gap-fill derivation ──────────────────────────
function gapFillDerive(rows) {
  const sorted = [...rows].sort((a, b) => new Date(a.kickoff_at) - new Date(b.kickoff_at));

  const teams = new Set();
  for (const m of sorted) {
    teams.add(m.home_team_id);
    teams.add(m.away_team_id);
  }
  const maxRound = 2 * (teams.size - 1);

  const used = new Map(); // team_id -> Set of round numbers
  const updates = [];
  for (const m of sorted) {
    if (!used.has(m.home_team_id)) used.set(m.home_team_id, new Set());
    if (!used.has(m.away_team_id)) used.set(m.away_team_id, new Set());
    const h = used.get(m.home_team_id);
    const a = used.get(m.away_team_id);
    let r = 1;
    while (h.has(r) || a.has(r)) r++;
    h.add(r);
    a.add(r);
    updates.push({ id: m.id, round: r > maxRound ? 'Play-offs' : `Regular Season - ${r}` });
  }
  return { updates, maxRound };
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

  let matchesUpdated = 0;
  const allUpdates = [];

  for (const [seasonId, rows] of bySeason.entries()) {
    const season = seasonById.get(seasonId);
    const comp = season ? compById.get(season.competition_id) : null;
    const label = `${comp?.name ?? '?'} ${season?.year ?? '?'}`;

    const rederive = REDERIVE_SEASON_IDS.has(seasonId);
    const effective = rederive ? rows.map((m) => ({ ...m, round: null })) : rows;
    const missing = effective.filter((m) => !hasRound(m)).length;

    if (debug) {
      console.log(`[debug] season_id=${seasonId} ${label} — ${rows.length} matches, ${missing} missing round${rederive ? ' (re-derive)' : ''}`);
    }
    if (missing === 0) continue;

    const anyKnown = effective.some(hasRound);
    if (anyKnown) {
      const updates = anchoredFill(effective);
      console.log(`[anchored] ${label} — filling ${updates.length} of ${rows.length} matches from existing rounds`);
      allUpdates.push(...updates);
    } else if (CUP_COMPETITIONS.includes(comp?.name)) {
      console.log(`[skip] ${label} — cup competition with no round anchors, left untouched`);
    } else {
      const { updates, maxRound } = gapFillDerive(effective);
      const playoffs = updates.filter((u) => u.round === 'Play-offs').length;
      console.log(
        `[derived] ${label} — ${updates.length} matches, rounds 1-${maxRound}${playoffs ? `, ${playoffs} labeled Play-offs` : ''}`
      );
      allUpdates.push(...updates);
    }
  }

  if (apply) {
    // Batch: one update per distinct round value (chunked), instead of
    // one round-trip per match.
    const byRound = new Map();
    for (const u of allUpdates) {
      if (!byRound.has(u.round)) byRound.set(u.round, []);
      byRound.get(u.round).push(u.id);
    }
    const CHUNK = 200;
    let done = 0;
    for (const [round, ids] of byRound.entries()) {
      for (let i = 0; i < ids.length; i += CHUNK) {
        const chunk = ids.slice(i, i + CHUNK);
        const { error } = await supabase.from('matches').update({ round }).in('id', chunk);
        if (error) {
          console.log(`  [error] failed to update ${chunk.length} matches (round="${round}"): ${error.message}`);
          continue;
        }
        matchesUpdated += chunk.length;
        done += chunk.length;
        if (done % 2000 < CHUNK) console.log(`  ...${done}/${allUpdates.length} updated`);
      }
    }
  }

  console.log(`\nDone. ${allUpdates.length} match(es) to update.`);
  if (apply) console.log(`${matchesUpdated} match(es) updated.`);
  else if (allUpdates.length > 0) console.log('Re-run with --apply to write round values.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
