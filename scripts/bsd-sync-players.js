// ============================================================
// BSD (sports.bzzoiro.com) — player profile enrichment
//
// Usage:
//   node scripts/bsd-sync-players.js --mode=match [--limit=N]
//     For players in our `players` table without a bsd_player_id, looks
//     them up via /api/v2/players/?name=<name> and, on a confident match,
//     stores bsd_player_id plus the full profile (nationality, DOB,
//     height/weight, market value, BSD rating/attributes, etc.) — the list
//     endpoint already returns everything, no per-player detail call needed.
//
//   node scripts/bsd-sync-players.js --mode=refresh [--limit=N]
//     Re-fetches /api/v2/players/{bsd_player_id}/ for players that already
//     have a bsd_player_id, to pick up updated ratings/market values.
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
const MODE = args.mode;
const LIMIT = args.limit ? parseInt(args.limit, 10) : null;

const BSD_BASE = 'https://sports.bzzoiro.com/api/v2';
const BSD_KEY = process.env.BIZZORIO_API_KEY;
const authHeaders = { Authorization: `Token ${BSD_KEY}` };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Retries transient network errors (e.g. ECONNRESET) with exponential
// backoff. `fn` should return a Supabase response ({ data, error }).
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

async function bsdFetch(path, params = {}, retries = 3) {
  const url = new URL(`${BSD_BASE}${path}`);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  });
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { headers: authHeaders });
      if (!res.ok) throw new Error(`${path} -> ${res.status} ${res.statusText}`);
      return res.json();
    } catch (err) {
      if (attempt >= retries) throw err;
      const delay = 500 * 2 ** attempt;
      console.warn(`  (fetch failed, retrying in ${delay}ms: ${err.message})`);
      await sleep(delay);
    }
  }
}

const norm = (s) => (s ?? '')
  .normalize('NFD').replace(/\p{Diacritic}/gu, '')
  .toLowerCase().trim();

// BSD sometimes ships untranslated placeholder keys ("trait_4",
// "weakness_2") in strengths/weaknesses — drop them so raw keys never
// reach the DB (the player page also filters at render for legacy rows).
const cleanTraitList = (values) => {
  const cleaned = (values ?? []).filter(v => !/^[a-z]+_\d+$/i.test(String(v).trim()));
  return cleaned.length > 0 ? cleaned : null;
};

function profileUpdate(p) {
  return {
    bsd_player_id: p.id,
    short_name: p.short_name || null,
    specific_position: p.specific_position || null,
    nationality: p.nationality || null,
    date_of_birth: p.date_of_birth || null,
    height_cm: p.height_cm || null,
    weight_kg: p.weight_kg || null,
    preferred_foot: p.preferred_foot || null,
    market_value_eur: p.market_value_eur || null,
    contract_until: p.contract_until || null,
    availability: p.availability || null,
    bsd_rating: p.rating ?? null,
    potential: p.potential || null,
    injury_risk: p.injury_risk || null,
    wage_eur_annual: p.wage_eur_annual || null,
    attributes: p.attributes ?? null,
    strengths: cleanTraitList(p.strengths),
    weaknesses: cleanTraitList(p.weaknesses),
  };
}

// Pick the best BSD candidate for a player.
// `historyBsdTeamIds` is the set of BSD team ids the player has actually
// appeared for in our DB (from player_appearances) — since lineups came from
// BSD in the first place, the right candidate's club is almost always in it.
// Order: filter by team history, then exact (accent-insensitive) name match,
// then single unambiguous result.
function pickBestMatch(candidates, player, historyBsdTeamIds) {
  if (candidates.length === 0) return null;

  let pool = candidates;
  if (historyBsdTeamIds && historyBsdTeamIds.size > 0) {
    const teamMatch = pool.filter(c => historyBsdTeamIds.has(c.current_team_id));
    if (teamMatch.length === 1) return teamMatch[0];
    if (teamMatch.length > 1) pool = teamMatch;
  }

  const playerName = norm(player.name);
  const exact = pool.filter(c => norm(c.name) === playerName || norm(c.short_name) === playerName);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) pool = exact;

  return pool.length === 1 ? pool[0] : null;
}

async function loadTeamBsdIds() {
  const map = new Map(); // teams.id -> bsd_team_id
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await withRetry(() => supabase.from('teams').select('id, bsd_team_id').range(from, from + pageSize - 1));
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const t of data) if (t.bsd_team_id) map.set(t.id, t.bsd_team_id);
    if (data.length < pageSize) break;
  }
  return map;
}

// player_id -> Set of BSD team ids the player has appeared for
async function loadPlayerTeamHistory(teamBsdIdByTeamId) {
  const history = new Map();
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await withRetry(() => supabase
      .from('player_appearances')
      .select('player_id, team_id')
      .range(from, from + pageSize - 1));
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const a of data) {
      const bsdId = teamBsdIdByTeamId.get(a.team_id);
      if (!bsdId) continue;
      let set = history.get(a.player_id);
      if (!set) { set = new Set(); history.set(a.player_id, set); }
      set.add(bsdId);
    }
    if (data.length < pageSize) break;
  }
  return history;
}

async function modeMatch() {
  const teamBsdIdByTeamId = await loadTeamBsdIds();
  console.log('Loading player team history…');
  const teamHistory = await loadPlayerTeamHistory(teamBsdIdByTeamId);
  console.log(`  → team history for ${teamHistory.size} players`);

  const players = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await withRetry(() => supabase
      .from('players')
      .select('id, name, slug, appearances, current_team_id')
      .is('bsd_player_id', null)
      .range(from, from + pageSize - 1));
    if (error) throw error;
    if (!data || data.length === 0) break;
    players.push(...data);
    if (data.length < pageSize) break;
  }

  const todo = LIMIT ? players.slice(0, LIMIT) : players;
  console.log(`${players.length} players without a BSD match, processing ${todo.length}…`);

  // bsd_player_id unique-constraint collisions: BSD resolved this player to
  // an id already linked to another of our rows — strong evidence the two
  // rows are the same person. Collected in the same {a, b} format
  // scripts/merge-players.js consumes.
  const collisions = [];
  let matched = 0, ambiguous = 0, notFound = 0;
  for (let i = 0; i < todo.length; i++) {
    const player = todo[i];
    if ((i + 1) % 50 === 0 || i === todo.length - 1) {
      console.log(`  … ${i + 1}/${todo.length} (matched=${matched} ambiguous=${ambiguous} not_found=${notFound})`);
    }
    let candidates;
    try {
      const page = await bsdFetch('/players/', { name: player.name, limit: 10 });
      candidates = Array.isArray(page) ? page : page.results ?? [];
    } catch (err) {
      console.error(`  ${player.name}: fetch failed — ${err.message}`);
      await sleep(150);
      continue;
    }

    const best = pickBestMatch(candidates, player, teamHistory.get(player.id));
    if (!best) {
      if (candidates.length === 0) notFound++;
      else ambiguous++;
      await sleep(150);
      continue;
    }

    const { error } = await withRetry(() => supabase.from('players').update(profileUpdate(best)).eq('id', player.id));
    if (error) {
      if (/players_bsd_player_id_key/.test(error.message)) {
        // bsd_player_id already linked to another row → likely the same real
        // player under a different name spelling. Record as a merge candidate.
        const { data: existing } = await withRetry(() => supabase
          .from('players')
          .select('id, name, slug, appearances, bsd_player_id')
          .eq('bsd_player_id', best.id)
          .single());
        if (existing) {
          collisions.push({
            a: existing,
            b: { id: player.id, name: player.name, slug: player.slug ?? null, appearances: player.appearances ?? null, bsd_player_id: null },
            shared_teams: [],
            bsd_name: best.name,
          });
          console.warn(`  ${player.name}: bsd id ${best.id} already on "${existing.name}" — recorded as merge candidate`);
        }
      } else {
        console.error(`  ${player.name}: update failed — ${error.message}`);
      }
    } else {
      matched++;
    }
    await sleep(150);
  }

  if (collisions.length > 0) {
    writeFileSync('bsd-collisions.json', JSON.stringify(collisions, null, 2));
    console.log(`→ ${collisions.length} bsd-id collisions written to bsd-collisions.json`);
    console.log('  Review and merge with: node scripts/merge-players.js --pairs=bsd-collisions.json');
  }
  console.log(`Done. matched=${matched} ambiguous=${ambiguous} not_found=${notFound}`);
}

async function modeRefresh() {
  const players = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await withRetry(() => supabase
      .from('players')
      .select('id, bsd_player_id')
      .not('bsd_player_id', 'is', null)
      .range(from, from + pageSize - 1));
    if (error) throw error;
    if (!data || data.length === 0) break;
    players.push(...data);
    if (data.length < pageSize) break;
  }

  const todo = LIMIT ? players.slice(0, LIMIT) : players;
  console.log(`${players.length} players with a BSD link, refreshing ${todo.length}…`);

  let refreshed = 0;
  for (let i = 0; i < todo.length; i++) {
    const player = todo[i];
    if ((i + 1) % 50 === 0 || i === todo.length - 1) {
      console.log(`  … ${i + 1}/${todo.length} (refreshed=${refreshed})`);
    }
    let bsdPlayer;
    try {
      bsdPlayer = await bsdFetch(`/players/${player.bsd_player_id}/`);
    } catch (err) {
      console.error(`  player ${player.id}: fetch failed — ${err.message}`);
      await sleep(150);
      continue;
    }

    const { error } = await withRetry(() => supabase.from('players').update(profileUpdate(bsdPlayer)).eq('id', player.id));
    if (error) console.error(`  player ${player.id}: update failed — ${error.message}`);
    else refreshed++;
    await sleep(150);
  }

  console.log(`Done. refreshed=${refreshed}`);
}

async function main() {
  if (MODE === 'match') return modeMatch();
  if (MODE === 'refresh') return modeRefresh();
  console.error('Usage: node scripts/bsd-sync-players.js --mode=match|refresh [--limit=N]');
  process.exit(1);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
