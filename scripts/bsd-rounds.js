// ============================================================
// Backfill TRUE round/week values from BSD.
//
// BSD events carry round_name + round_number, but bsd-sync.js used
// `round_name ?? ...`, and BSD often sends round_name as '' (empty
// string, not null) — so the real round_number was thrown away and
// matches were stored with round=''. Later scripts then GUESSED
// weeks from kickoff dates (derive-rounds.js), which can never
// recover the official schedule for postponed matches.
//
// This script re-fetches each season's events from BSD and writes
// the OFFICIAL round onto our matches (matched by bsd_event_id).
// Label format matches API-Football's: "Regular Season - N" for
// domestic leagues, round_name (or "Round N") for cups. It
// overwrites previously DERIVED labels on BSD rows, but never
// touches rows that came from API-Football (api_football_id set
// and bsd_event_id null).
//
// Usage:
//   node scripts/bsd-rounds.js --inspect --league=super-lig --year=2025
//       Show distinct round_name/round_number combos BSD returns.
//   node scripts/bsd-rounds.js [--league=slug] [--year=YYYY]    # dry run
//   node scripts/bsd-rounds.js --apply [--league=slug] [--year=YYYY]
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const apply = process.argv.includes('--apply');
const inspectMode = process.argv.includes('--inspect');
const leagueFilter = process.argv.find((a) => a.startsWith('--league='))?.split('=')[1];
const yearFilter = process.argv.find((a) => a.startsWith('--year='))?.split('=')[1];

// Same registry as bsd-sync.js (cups have country: null).
const LEAGUES = {
  'super-lig':                { bsdLeagueId: 11, apiFootballId: 203, country: 'Turkey' },
  'premier-league':           { bsdLeagueId: 1,  apiFootballId: 39,  country: 'England' },
  'la-liga':                  { bsdLeagueId: 3,  apiFootballId: 140, country: 'Spain' },
  'bundesliga':               { bsdLeagueId: 5,  apiFootballId: 78,  country: 'Germany' },
  'serie-a':                  { bsdLeagueId: 4,  apiFootballId: 135, country: 'Italy' },
  'ligue-1':                  { bsdLeagueId: 6,  apiFootballId: 61,  country: 'France' },
  'eredivisie':               { bsdLeagueId: 10, apiFootballId: 88,  country: 'Netherlands' },
  'liga-portugal':            { bsdLeagueId: 2,  apiFootballId: 94,  country: 'Portugal' },
  'champions-league':         { bsdLeagueId: 7,  apiFootballId: 2,   country: null },
  'europa-league':            { bsdLeagueId: 8,  apiFootballId: 3,   country: null },
  'world-cup':                { bsdLeagueId: 27, apiFootballId: 1,   country: null },
  'belgium-pro-league':       { bsdLeagueId: 14, apiFootballId: 144, country: 'Belgium' },
  'saudi-pro-league':         { bsdLeagueId: 17, apiFootballId: 307, country: 'Saudi Arabia' },
  'championship':             { bsdLeagueId: 12, apiFootballId: 40,  country: 'England' },
  'greece-super-league':      { bsdLeagueId: 24, apiFootballId: 197, country: 'Greece' },
  'j1-league':                { bsdLeagueId: 49, apiFootballId: 98,  country: 'Japan' },
  'brasileirao':              { bsdLeagueId: 9,  apiFootballId: 71,  country: 'Brazil' },
  'norway-eliteserien':       { bsdLeagueId: 54, apiFootballId: 103, country: 'Norway' },
  'finland-veikkausliiga':    { bsdLeagueId: 55, apiFootballId: 244, country: 'Finland' },
  'sweden-allsvenskan':       { bsdLeagueId: 26, apiFootballId: 113, country: 'Sweden' },
  'switzerland-super-league': { bsdLeagueId: 15, apiFootballId: 207, country: 'Switzerland' },
};

const BSD_BASE = 'https://sports.bzzoiro.com/api/v2';
const BSD_KEY = process.env.BIZZORIO_API_KEY;
const authHeaders = { Authorization: `Token ${BSD_KEY}` };

async function bsdFetch(path, params = {}) {
  const url = new URL(`${BSD_BASE}${path}`);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  });
  const res = await fetch(url, { headers: authHeaders });
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${res.statusText}`);
  return res.json();
}

async function bsdFetchAll(path, params = {}) {
  const limit = 200;
  let offset = 0;
  const all = [];
  for (;;) {
    const page = await bsdFetch(path, { ...params, limit, offset });
    const items = Array.isArray(page) ? page : page.results ?? [];
    all.push(...items);
    const total = Array.isArray(page) ? items.length : page.count ?? items.length;
    offset += items.length;
    if (items.length === 0 || offset >= total) break;
  }
  return all;
}

async function fetchAllRows(table, select, filter) {
  const rows = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    let q = supabase.from(table).select(select).range(from, from + pageSize - 1);
    if (filter) q = filter(q);
    const { data, error } = await q;
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows;
}

function roundLabel(event, isLeague, isPlayoff) {
  if (event.round_name) return event.round_name;
  if (event.round_number != null) {
    if (isPlayoff) return `Play-offs - ${event.round_number}`;
    return isLeague ? `Regular Season - ${event.round_number}` : `Round ${event.round_number}`;
  }
  return null;
}

// Some leagues (Belgian Pro League) restart round_number at 1 for the
// play-off phase with round_name still empty, colliding with the regular
// season's "Regular Season - 1..N" labels. The play-off phase is the set
// of small-numbered rounds kicking off AFTER the season's final regular
// round has been played.
function playoffEventIds(events) {
  const numbered = events.filter((e) => !e.round_name && e.round_number != null && e.event_date);
  if (numbered.length === 0) return new Set();
  const maxRound = Math.max(...numbered.map((e) => e.round_number));
  const lastRegular = Math.max(
    ...numbered.filter((e) => e.round_number === maxRound).map((e) => new Date(e.event_date).getTime())
  );
  const ids = new Set();
  for (const e of numbered) {
    if (e.round_number < maxRound && new Date(e.event_date).getTime() > lastRegular) ids.add(e.id);
  }
  return ids;
}

async function main() {
  const competitions = await fetchAllRows('competitions', 'id, name, api_football_id');
  const compByApiId = new Map(competitions.map((c) => [c.api_football_id, c]));
  const seasons = await fetchAllRows('seasons', 'id, year, competition_id');

  const allUpdates = []; // { id, round }
  let noRoundInfo = 0;

  for (const [slug, cfg] of Object.entries(LEAGUES)) {
    if (leagueFilter && slug !== leagueFilter) continue;
    if (cfg.bsdLeagueId == null) continue;
    const comp = compByApiId.get(cfg.apiFootballId);
    if (!comp) continue;

    const ourSeasons = seasons.filter(
      (s) => s.competition_id === comp.id && (!yearFilter || String(s.year) === yearFilter)
    );
    if (ourSeasons.length === 0) continue;

    let bsdSeasons;
    try {
      bsdSeasons = (await bsdFetch(`/leagues/${cfg.bsdLeagueId}/seasons/`)).seasons;
    } catch (e) {
      console.log(`[error] ${slug}: failed to list BSD seasons — ${e.message}`);
      continue;
    }

    for (const season of ourSeasons) {
      const bsdSeason = bsdSeasons.find((s) => String(s.year) === String(season.year));
      if (!bsdSeason) continue;

      // Only matches that came from / are linked to BSD can be backfilled.
      const ours = await fetchAllRows(
        'matches',
        'id, bsd_event_id, round, api_football_id',
        (q) => q.eq('season_id', season.id).not('bsd_event_id', 'is', null)
      );
      if (ours.length === 0) continue;

      let events;
      try {
        events = await bsdFetchAll('/events/', { league_id: cfg.bsdLeagueId, season_id: bsdSeason.id });
      } catch (e) {
        console.log(`[error] ${comp.name} ${season.year}: failed to fetch events — ${e.message}`);
        continue;
      }

      if (inspectMode) {
        const combos = new Map();
        for (const ev of events) {
          const k = `round_name=${JSON.stringify(ev.round_name)} round_number=${JSON.stringify(ev.round_number)}`;
          combos.set(k, (combos.get(k) ?? 0) + 1);
        }
        console.log(`\n=== ${comp.name} ${season.year} — ${events.length} BSD events ===`);
        for (const [k, n] of [...combos.entries()].sort()) console.log(`  ${String(n).padStart(4)}x ${k}`);
        continue;
      }

      const playoffs = cfg.country != null ? playoffEventIds(events) : new Set();
      if (playoffs.size > 0) {
        console.log(`[${comp.name} ${season.year}] ${playoffs.size} events detected as play-off phase (round_number restarted)`);
      }
      const labelByEventId = new Map();
      for (const ev of events) {
        const label = roundLabel(ev, cfg.country != null, playoffs.has(ev.id));
        if (label != null) labelByEventId.set(ev.id, label);
      }

      const fetchedIds = new Set(events.map((ev) => ev.id));

      let updated = 0;
      let missing = 0; // event fetched, but no round_name/round_number
      let notFetched = 0; // our bsd_event_id absent from the /events/ response
      for (const m of ours) {
        const label = labelByEventId.get(m.bsd_event_id);
        if (label == null) {
          if (fetchedIds.has(m.bsd_event_id)) missing++;
          else notFetched++;
          continue;
        }
        // API-Football rows that also carry a bsd_event_id keep their
        // official API-Football label unless it's empty.
        if (m.api_football_id != null && m.round) continue;
        if (label !== m.round) {
          allUpdates.push({ id: m.id, round: label });
          updated++;
        }
      }
      noRoundInfo += missing;
      if (updated > 0 || missing > 0 || notFetched > 0) {
        console.log(
          `[${comp.name} ${season.year}] ${ours.length} BSD-linked matches — ${updated} to update, ` +
          `${missing} events with no round fields, ${notFetched} of our bsd_event_ids NOT in the /events/ response`
        );
      }
    }
  }

  if (inspectMode) return;

  if (apply && allUpdates.length > 0) {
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
        done += chunk.length;
        if (done % 2000 < CHUNK) console.log(`  ...${done}/${allUpdates.length} updated`);
      }
    }
    console.log(`\nDone. ${done} match(es) updated with official BSD rounds.`);
  } else {
    console.log(`\nDone. ${allUpdates.length} match(es) to update${noRoundInfo ? `, ${noRoundInfo} BSD events had no round info` : ''}.`);
    if (allUpdates.length > 0) console.log('Re-run with --apply to write.');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
