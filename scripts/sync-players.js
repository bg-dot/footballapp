// ============================================================
// Player sync — derives `players` and `player_appearances` rows from
// bsd_match_data.lineups / .incidents.
//
// Player identity is name-based (BSD lineup player ids are mostly null),
// so players are upserted by a slug derived from their name. Re-running
// is safe: appearances are upserted on (player_id, match_id), and player
// aggregate stats (appearances/goals/cards) are recomputed at the end.
//
// Usage:
//   node scripts/sync-players.js [--limit=N]
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const args = Object.fromEntries(process.argv.slice(2).map(a => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v ?? true];
}));
const LIMIT = args.limit ? parseInt(args.limit, 10) : null;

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

function slugify(name) {
  return name
    .normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Abbreviated lineup names ("J. Martinez") are shared by several different
// real players, so a global name slug merges them into one row (Inter's
// goalkeeper + a Mechelen defender + ...). Those names are keyed PER TEAM
// instead: slug = "j-martinez-inter". Full names stay global so transfers
// keep one row. Keep in sync with lib/slugify.ts::isAbbreviatedPlayerName
// and scripts/split-ambiguous-players.js.
const ABBREVIATED_RE = /^\p{L}\.\s/u;

function playerSlug(name, teamName) {
  const base = slugify(name);
  if (!base) return base;
  if (ABBREVIATED_RE.test(name.trim()) && teamName) {
    const teamSlug = slugify(teamName);
    if (teamSlug) return `${base}-${teamSlug}`;
  }
  return base;
}

async function loadTeamNames() {
  const map = new Map(); // team_id -> name
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await withRetry(() => supabase.from('teams').select('id, name').range(from, from + pageSize - 1));
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const t of data) map.set(t.id, t.name);
    if (data.length < pageSize) break;
  }
  return map;
}

// Per-player event stats derived from the incidents feed (matched by name,
// same approach as components/MatchLineups.tsx::buildPlayerEvents).
function buildEvents(incidents, isHome) {
  const map = new Map();
  const get = (name) => {
    let e = map.get(name);
    if (!e) {
      e = { goals: 0, ownGoals: 0, yellow: false, red: false, subIn: null, subOut: null };
      map.set(name, e);
    }
    return e;
  };
  for (const inc of incidents ?? []) {
    if (inc.minute < 0) continue;
    if (inc.type === 'goal' && inc.player) {
      const ownGoal = inc.goal_type === 'own';
      const belongsToSide = ownGoal ? inc.is_home !== isHome : inc.is_home === isHome;
      if (belongsToSide) {
        const e = get(inc.player);
        if (ownGoal) e.ownGoals++;
        else e.goals++;
      }
    } else if (inc.type === 'card' && inc.player && inc.is_home === isHome) {
      const e = get(inc.player);
      if (inc.card_type === 'red') e.red = true;
      else e.yellow = true;
    } else if (inc.type === 'substitution' && inc.is_home === isHome) {
      if (inc.player_out) get(inc.player_out).subOut = inc.minute;
      if (inc.player_in) get(inc.player_in).subIn = inc.minute;
    }
  }
  return map;
}

async function fetchRows() {
  const rows = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await withRetry(() => supabase
      .from('bsd_match_data')
      // finished matches only — pre-published lineups for scheduled/postponed
      // fixtures must not create appearances or steer current_team_id
      .select('match_id, lineups, incidents, matches!inner(home_team_id, away_team_id, kickoff_at, status)')
      .not('lineups', 'is', null)
      .eq('matches.status', 'finished')
      .range(from, from + pageSize - 1));
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    if (LIMIT && rows.length >= LIMIT) break;
  }
  return LIMIT ? rows.slice(0, LIMIT) : rows;
}

async function loadPlayerCache() {
  const cache = new Map(); // slug -> { id, name }
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await withRetry(() => supabase.from('players').select('id, slug, name').range(from, from + pageSize - 1));
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const p of data) cache.set(p.slug, p);
    if (data.length < pageSize) break;
  }
  return cache;
}

async function main() {
  console.log('Fetching bsd_match_data rows with lineups…');
  const rows = await fetchRows();
  console.log(`  → ${rows.length} matches with lineup data`);

  const cache = await loadPlayerCache();
  console.log(`  → ${cache.size} existing players`);

  const teamNames = await loadTeamNames();
  console.log(`  → ${teamNames.size} team names loaded`);

  // Pass 1 — fully in-memory: collect new players and appearances keyed by
  // slug, so player creation can be batched instead of one insert per player.
  const newPlayers = new Map(); // slug -> { name, slug, position }
  const rawAppearances = []; // appearance rows with `slug` instead of player_id
  const teamUpdatesBySlug = new Map(); // slug -> { team_id, seenAt }
  let skipped = 0;

  console.log('Processing matches (in memory)…');
  for (const row of rows) {
    const match = row.matches;
    if (!match || !match.kickoff_at) { skipped++; continue; }
    const lineups = row.lineups?.lineups;
    if (!lineups) { skipped++; continue; }

    for (const side of ['home', 'away']) {
      const lineup = lineups[side];
      if (!lineup) continue;

      const teamId = side === 'home' ? match.home_team_id : match.away_team_id;
      const incidents = row.incidents && !row.incidents.error ? row.incidents.incidents : null;
      const events = buildEvents(incidents, side === 'home');

      const xi = (lineup.players ?? []).map(p => ({ ...p, started: true }));
      const subs = (lineup.substitutes ?? []).map(p => ({ ...p, started: false }));

      for (const p of [...xi, ...subs]) {
        if (!p.name) continue;
        const slug = playerSlug(p.name, teamNames.get(teamId));
        if (!slug) continue;

        if (!cache.has(slug) && !newPlayers.has(slug)) {
          newPlayers.set(slug, { name: p.name, slug, position: p.position || null });
        }

        const e = events.get(p.name) ?? events.get(p.short_name) ?? null;

        rawAppearances.push({
          slug,
          kickoff_at: match.kickoff_at,
          match_id: row.match_id,
          team_id: teamId,
          position: p.position || null,
          jersey_number: p.jersey_number ?? null,
          started: p.started,
          goals: e?.goals ?? 0,
          own_goals: e?.ownGoals ?? 0,
          yellow_card: e?.yellow ?? false,
          red_card: e?.red ?? false,
          sub_in_minute: e?.subIn ?? null,
          sub_out_minute: e?.subOut ?? null,
        });

        const prev = teamUpdatesBySlug.get(slug);
        if (!prev || new Date(match.kickoff_at) > new Date(prev.seenAt)) {
          teamUpdatesBySlug.set(slug, { team_id: teamId, seenAt: match.kickoff_at });
        }
      }
    }
  }

  console.log(`  → ${rawAppearances.length} player-appearances found (${skipped} matches skipped, no lineup/kickoff)`);
  console.log(`  → ${newPlayers.size} new players to create`);

  // Batch-create new players (500 per request)
  const newRows = [...newPlayers.values()];
  for (let i = 0; i < newRows.length; i += 500) {
    const batch = newRows.slice(i, i + 500);
    const { data, error } = await withRetry(() => supabase
      .from('players')
      .upsert(batch, { onConflict: 'slug', ignoreDuplicates: true })
      .select('id, slug, name'));
    if (error) throw error;
    for (const p of data ?? []) cache.set(p.slug, p);
    console.log(`  … created players ${Math.min(i + 500, newRows.length)}/${newRows.length}`);
  }

  // ignoreDuplicates can omit pre-existing rows from the response — reload
  // the cache if anything is still missing.
  if (newRows.some(p => !cache.has(p.slug))) {
    const fresh = await loadPlayerCache();
    for (const [slug, p] of fresh) cache.set(slug, p);
  }

  // Resolve slugs to player ids, deduping (player, match) pairs — duplicate
  // rows in one upsert batch would error ("cannot affect row a second time").
  const appearances = [];
  const seenPairs = new Set();
  for (const { slug, ...rest } of rawAppearances) {
    const player = cache.get(slug);
    if (!player) continue;
    const key = `${player.id}:${rest.match_id}`;
    if (seenPairs.has(key)) continue;
    seenPairs.add(key);
    appearances.push({ player_id: player.id, ...rest });
  }

  console.log('Upserting player_appearances…');
  const totalBatches = Math.ceil(appearances.length / 500);
  for (let i = 0; i < appearances.length; i += 500) {
    // kickoff_at is only carried for the in-memory stats pass below
    const batch = appearances.slice(i, i + 500).map(({ kickoff_at, ...row }) => row);
    const { error } = await withRetry(() => supabase.from('player_appearances').upsert(batch, { onConflict: 'player_id,match_id' }));
    if (error) throw error;
    console.log(`  … batch ${i / 500 + 1}/${totalBatches}`);
  }

  // Batch current_team_id updates via upsert on id (name/slug included since
  // they're required columns; values are unchanged).
  console.log('Updating current_team_id for players…');
  const teamRows = [];
  for (const [slug, { team_id }] of teamUpdatesBySlug) {
    const player = cache.get(slug);
    if (player && team_id) teamRows.push({ id: player.id, name: player.name, slug, current_team_id: team_id });
  }
  for (let i = 0; i < teamRows.length; i += 500) {
    const batch = teamRows.slice(i, i + 500);
    const { error } = await withRetry(() => supabase.from('players').upsert(batch, { onConflict: 'id' }));
    if (error) throw error;
    console.log(`  … ${Math.min(i + 500, teamRows.length)}/${teamRows.length}`);
  }

  // Aggregate stats are computed from this run's full appearance set (the
  // upsert above makes the DB match it), so no re-reads are needed.
  console.log('Recomputing player aggregate stats…');
  const byPlayer = new Map();
  for (const a of appearances) {
    let s = byPlayer.get(a.player_id);
    if (!s) {
      s = { appearances: 0, goals: 0, own_goals: 0, yellow_cards: 0, red_cards: 0, first: null, last: null };
      byPlayer.set(a.player_id, s);
    }
    s.appearances++;
    s.goals += a.goals;
    s.own_goals += a.own_goals;
    if (a.yellow_card) s.yellow_cards++;
    if (a.red_card) s.red_cards++;
    const ko = a.kickoff_at;
    if (ko) {
      if (!s.first || ko < s.first) s.first = ko;
      if (!s.last || ko > s.last) s.last = ko;
    }
  }

  const playerById = new Map([...cache.values()].map(p => [p.id, p]));
  const statRows = [];
  for (const [playerId, s] of byPlayer) {
    const player = playerById.get(playerId);
    if (!player) continue;
    statRows.push({
      id: playerId,
      name: player.name,
      slug: player.slug,
      appearances: s.appearances,
      goals: s.goals,
      own_goals: s.own_goals,
      yellow_cards: s.yellow_cards,
      red_cards: s.red_cards,
      first_seen_at: s.first,
      last_seen_at: s.last,
      updated_at: new Date().toISOString(),
    });
  }
  for (let i = 0; i < statRows.length; i += 500) {
    const batch = statRows.slice(i, i + 500);
    const { error } = await withRetry(() => supabase.from('players').upsert(batch, { onConflict: 'id' }));
    if (error) throw error;
    console.log(`  … ${Math.min(i + 500, statRows.length)}/${statRows.length}`);
  }

  console.log(`Done. ${cache.size} players total, ${appearances.length} appearances upserted.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
