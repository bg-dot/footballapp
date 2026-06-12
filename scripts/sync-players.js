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
      .select('match_id, lineups, incidents, matches(home_team_id, away_team_id, kickoff_at, status)')
      .not('lineups', 'is', null)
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

async function getOrCreatePlayer(cache, name, position) {
  const slug = slugify(name);
  if (!slug) return null;
  let player = cache.get(slug);
  if (player) return player;

  const { data, error } = await withRetry(() => supabase
    .from('players')
    .insert({ name, slug, position: position || null })
    .select('id, slug, name')
    .single());
  if (error) {
    // Slug collision (e.g. re-run race) — fetch the existing row.
    const { data: existing } = await withRetry(() => supabase.from('players').select('id, slug, name').eq('slug', slug).single());
    if (existing) {
      cache.set(slug, existing);
      return existing;
    }
    throw error;
  }
  cache.set(slug, data);
  return data;
}

async function main() {
  console.log('Fetching bsd_match_data rows with lineups…');
  const rows = await fetchRows();
  console.log(`  → ${rows.length} matches with lineup data`);

  const cache = await loadPlayerCache();
  console.log(`  → ${cache.size} existing players`);

  const appearances = []; // pending upserts
  const teamUpdates = new Map(); // player_id -> { team_id, seenAt }
  let processed = 0, skipped = 0;

  console.log('Processing matches…');
  for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
    const row = rows[rowIdx];
    if ((rowIdx + 1) % 500 === 0 || rowIdx === rows.length - 1) {
      console.log(`  … match ${rowIdx + 1}/${rows.length} (${cache.size} players, ${appearances.length} appearances so far)`);
    }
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
        const player = await getOrCreatePlayer(cache, p.name, p.position);
        if (!player) continue;

        const e = events.get(p.name) ?? events.get(p.short_name) ?? null;

        appearances.push({
          player_id: player.id,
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

        const prev = teamUpdates.get(player.id);
        if (!prev || new Date(match.kickoff_at) > new Date(prev.seenAt)) {
          teamUpdates.set(player.id, { team_id: teamId, seenAt: match.kickoff_at });
        }
        processed++;
      }
    }
  }

  console.log(`  → ${processed} player-appearances found (${skipped} matches skipped, no lineup/kickoff)`);

  console.log('Upserting player_appearances…');
  const totalBatches = Math.ceil(appearances.length / 500);
  for (let i = 0; i < appearances.length; i += 500) {
    const batch = appearances.slice(i, i + 500);
    const { error } = await withRetry(() => supabase.from('player_appearances').upsert(batch, { onConflict: 'player_id,match_id' }));
    if (error) throw error;
    console.log(`  … batch ${i / 500 + 1}/${totalBatches}`);
  }

  console.log('Updating current_team_id for players…');
  let teamUpdateCount = 0;
  for (const [playerId, { team_id }] of teamUpdates) {
    if (!team_id) continue;
    const { error } = await withRetry(() => supabase.from('players').update({ current_team_id: team_id }).eq('id', playerId));
    if (error) throw error;
    teamUpdateCount++;
    if (teamUpdateCount % 250 === 0) console.log(`  … ${teamUpdateCount}/${teamUpdates.size} players`);
  }

  console.log('Recomputing player aggregate stats…');
  const playerIds = [...new Set(appearances.map(a => a.player_id))];
  for (let i = 0; i < playerIds.length; i += 100) {
    console.log(`  … players ${Math.min(i + 100, playerIds.length)}/${playerIds.length}`);
    const batch = playerIds.slice(i, i + 100);
    const { data: stats, error } = await withRetry(() => supabase
      .from('player_appearances')
      .select('player_id, goals, own_goals, yellow_card, red_card, match_id, matches(kickoff_at)')
      .in('player_id', batch));
    if (error) throw error;

    const byPlayer = new Map();
    for (const a of stats) {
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
      const ko = a.matches?.kickoff_at;
      if (ko) {
        if (!s.first || ko < s.first) s.first = ko;
        if (!s.last || ko > s.last) s.last = ko;
      }
    }

    for (const [playerId, s] of byPlayer) {
      const { error: updErr } = await withRetry(() => supabase
        .from('players')
        .update({
          appearances: s.appearances,
          goals: s.goals,
          own_goals: s.own_goals,
          yellow_cards: s.yellow_cards,
          red_cards: s.red_cards,
          first_seen_at: s.first,
          last_seen_at: s.last,
          updated_at: new Date().toISOString(),
        })
        .eq('id', playerId));
      if (updErr) throw updErr;
    }
  }

  console.log(`Done. ${cache.size} players total, ${appearances.length} appearances upserted.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
