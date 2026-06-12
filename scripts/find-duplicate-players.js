// ============================================================
// Duplicate player detector (read-only — writes a JSON report,
// makes zero changes to the database).
//
// Same real player can end up as multiple `players` rows because
// `sync-players.js` identifies players by a slug derived from the
// name as it appears in a given lineup source (e.g. "Felix Uduokhai"
// vs "F. Uduokhai").
//
// Candidate pairs are found using only data already in Supabase:
//   - normalized surname must match exactly
//   - first names must be "compatible" (identical, or one is a
//     single-letter initial matching the other's first letter)
//   - the two players must share at least one team (via
//     player_appearances.team_id)
//   - HARD VETO: if the two players ever appear in the same
//     match_id, they are provably different people and the pair
//     is rejected outright.
//
// Usage:
//   node scripts/find-duplicate-players.js [--out=duplicate-players.json]
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';
import { writeFileSync } from 'fs';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const args = Object.fromEntries(process.argv.slice(2).map(a => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v ?? true];
}));
const OUT = args.out || 'duplicate-players.json';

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

// Two first-name tokens are "compatible" if identical, or one is a
// single letter matching the other's first letter (e.g. "f" / "felix").
function firstNamesCompatible(a, b) {
  if (a === b) return true;
  if (a.length === 1 && b.startsWith(a)) return true;
  if (b.length === 1 && a.startsWith(b)) return true;
  return false;
}

async function loadPlayers() {
  const players = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await withRetry(() => supabase
      .from('players')
      .select('id, name, slug, appearances, bsd_player_id')
      .range(from, from + pageSize - 1));
    if (error) throw error;
    if (!data || data.length === 0) break;
    players.push(...data);
    if (data.length < pageSize) break;
  }
  return players;
}

// player_id -> { matchIds: Set, teamIds: Set }
async function loadAppearanceInfo() {
  const info = new Map();
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await withRetry(() => supabase
      .from('player_appearances')
      .select('player_id, match_id, team_id')
      .range(from, from + pageSize - 1));
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const a of data) {
      let e = info.get(a.player_id);
      if (!e) { e = { matchIds: new Set(), teamIds: new Set() }; info.set(a.player_id, e); }
      e.matchIds.add(a.match_id);
      if (a.team_id) e.teamIds.add(a.team_id);
    }
    if (data.length < pageSize) break;
    if (from % 50000 === 0) console.log(`  … loaded appearances up to row ${from + pageSize}`);
  }
  return info;
}

function setsIntersect(a, b) {
  for (const x of a) if (b.has(x)) return true;
  return false;
}

async function main() {
  console.log('Loading players…');
  const players = await loadPlayers();
  console.log(`  → ${players.length} players`);

  console.log('Loading player_appearances (match/team history)…');
  const info = await loadAppearanceInfo();
  console.log(`  → appearance history for ${info.size} players`);

  // Precompute normalized tokens, surname for each player.
  const enriched = players.map(p => {
    const tokens = normTokens(p.name);
    return {
      ...p,
      tokens,
      surname: tokens.length > 1 ? tokens[tokens.length - 1] : tokens[0] ?? '',
      firstName: tokens.length > 1 ? tokens[0] : null,
    };
  });

  // Group by surname.
  const bySurname = new Map();
  for (const p of enriched) {
    if (!p.surname) continue;
    let arr = bySurname.get(p.surname);
    if (!arr) { arr = []; bySurname.set(p.surname, arr); }
    arr.push(p);
  }

  console.log(`Scanning ${bySurname.size} surname groups for candidates…`);
  const candidates = [];
  let groupsChecked = 0;
  for (const group of bySurname.values()) {
    groupsChecked++;
    if (group.length < 2) continue;

    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];

        // Single-token names (just a surname, no first name) — only
        // match if both are single-token and the surname is identical
        // (already guaranteed by grouping); skip pairs where one has
        // a first name and the other doesn't, too ambiguous.
        if (!a.firstName !== !b.firstName) continue;
        if (a.firstName && b.firstName && !firstNamesCompatible(a.firstName, b.firstName)) continue;

        const infoA = info.get(a.id);
        const infoB = info.get(b.id);
        if (!infoA || !infoB) continue;

        // Hard veto: same player can't appear twice in one match.
        if (setsIntersect(infoA.matchIds, infoB.matchIds)) continue;

        // Must share at least one team across their history.
        if (!setsIntersect(infoA.teamIds, infoB.teamIds)) continue;

        candidates.push({
          a: { id: a.id, name: a.name, slug: a.slug, appearances: a.appearances, bsd_player_id: a.bsd_player_id },
          b: { id: b.id, name: b.name, slug: b.slug, appearances: b.appearances, bsd_player_id: b.bsd_player_id },
          shared_teams: [...infoA.teamIds].filter(t => infoB.teamIds.has(t)),
        });
      }
    }
  }

  console.log(`  → ${groupsChecked} surname groups checked, ${candidates.length} candidate pairs found`);
  writeFileSync(OUT, JSON.stringify(candidates, null, 2));
  console.log(`Wrote ${candidates.length} candidates to ${OUT}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
