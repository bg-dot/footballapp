// ============================================================
// BSD (sports.bzzoiro.com) — Phase 0 Pilot
//
// Goal: decide go/no-go on BSD as a data source for Süper Lig.
// Measures:
//   1. Auth — which header format the API key works with
//   2. Coverage — Süper Lig league/season(s) found, historical depth
//   3. Match rate — BSD team names vs our Supabase teams for Süper Lig
//   4. Stats quality — for a sample of finished matches, which
//      sub-resources (stats/lineups/incidents/prediction/odds) are populated
//
// Usage:
//   node scripts/bsd-pilot.js
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const BSD_BASE = 'https://sports.bzzoiro.com/api/v2';
const BSD_KEY = process.env.BIZZORIO_API_KEY;

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!BSD_KEY) {
  console.error('Missing BIZZORIO_API_KEY in .env.local');
  process.exit(1);
}

const supabase = SUPABASE_URL && SUPABASE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_KEY)
  : null;

// ── Auth discovery ──────────────────────────────────────────
// Docs mark every endpoint "Authorizations: None", but a key was
// issued, so we probe a few common schemes against a cheap endpoint
// and lock onto whichever returns 200 first.

const AUTH_VARIANTS = [
  { label: 'Authorization: Token <key> (DRF default)', headers: { Authorization: `Token ${BSD_KEY}` } },
  { label: 'Authorization: Bearer <key>', headers: { Authorization: `Bearer ${BSD_KEY}` } },
  { label: 'Authorization: Api-Key <key>', headers: { Authorization: `Api-Key ${BSD_KEY}` } },
  { label: 'X-API-Key: <key>', headers: { 'X-API-Key': BSD_KEY } },
  { label: 'X-Api-Key: <key> (lowercase variant)', headers: { 'x-api-key': BSD_KEY } },
  { label: '?api_key=<key> query param', headers: {}, query: { api_key: BSD_KEY } },
  { label: '?key=<key> query param', headers: {}, query: { key: BSD_KEY } },
  { label: '?token=<key> query param', headers: {}, query: { token: BSD_KEY } },
  { label: 'no auth (key not required)', headers: {} },
];

let activeAuth = null;

async function discoverAuth() {
  for (const variant of AUTH_VARIANTS) {
    const url = new URL(`${BSD_BASE}/bookmakers/`);
    Object.entries(variant.query ?? {}).forEach(([k, v]) => url.searchParams.set(k, v));

    const res = await fetch(url, { headers: variant.headers });
    if (res.ok) {
      activeAuth = variant;
      console.log(`[auth] using "${variant.label}" (${res.status})`);
      return;
    }
    console.log(`[auth] "${variant.label}" -> ${res.status}`);
  }
  throw new Error('No working auth scheme found against /bookmakers/');
}

async function bsdFetch(path, params = {}) {
  const url = new URL(`${BSD_BASE}${path}`);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  });
  Object.entries(activeAuth.query ?? {}).forEach(([k, v]) => url.searchParams.set(k, v));

  const res = await fetch(url, { headers: activeAuth.headers });
  if (!res.ok) {
    throw new Error(`${path} -> ${res.status} ${res.statusText}`);
  }
  return res.json();
}

// ── Helpers ──────────────────────────────────────────────────

function normalizeTeamName(name) {
  return name
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // strip accents
    .replace(/\b(fc|fk|sk|ac|cf|sc|jk|caykur|spor kulübü)\b/g, '')
    .replace(/spor\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

// ── Steps ────────────────────────────────────────────────────

async function findSuperLig() {
  for (const country of ['Turkey', 'Türkiye']) {
    const leagues = await bsdFetch('/leagues/', { country, limit: 200 });
    const list = Array.isArray(leagues) ? leagues : leagues.results ?? [];
    const match = list.find((l) => /s.per\s*lig/i.test(l.name));
    if (match) return match;
    if (list.length) console.log(`[leagues] country="${country}" -> ${list.map((l) => l.name).join(', ')}`);
  }
  return null;
}

async function getEvents(leagueId, seasonId) {
  const events = await bsdFetch('/events/', { league_id: leagueId, season_id: seasonId, limit: 200 });
  if (!Array.isArray(events)) {
    console.log(`[events] response count=${events.count}, returned=${events.results?.length}`);
    return events.results ?? [];
  }
  return events;
}

async function getBsdTeams(leagueId) {
  const teams = await bsdFetch('/teams/', { league_id: leagueId, limit: 200 });
  if (!Array.isArray(teams)) {
    console.log(`[teams] response count=${teams.count}, returned=${teams.results?.length}`);
    return teams.results ?? [];
  }
  return teams;
}

async function getOurSuperLigTeams() {
  if (!supabase) return null;

  const { data: allComps, error: allCompErr } = await supabase.from('competitions').select('id, name');
  if (allCompErr) {
    console.log(`[db] error reading competitions: ${allCompErr.message}`);
    return null;
  }
  console.log(`[db] competitions on file: ${allComps.map((c) => `${c.id}:${c.name}`).join(', ')}`);

  const comp = allComps.find((c) => /s.per\s*lig/i.test(c.name));
  if (!comp) {
    console.log('[db] no "Süper Lig" competition row found above');
    return null;
  }

  const { data: allSeasons, error: seasonsErr } = await supabase
    .from('seasons')
    .select('id, year, current')
    .eq('competition_id', comp.id);
  if (seasonsErr) {
    console.log(`[db] error reading seasons: ${seasonsErr.message}`);
    return null;
  }
  console.log(`[db] seasons for competition ${comp.id}: ${JSON.stringify(allSeasons)}`);

  const season = allSeasons.find((s) => s.current) ?? allSeasons[0];
  if (!season) {
    console.log('[db] no season rows for Süper Lig competition');
    return null;
  }

  const { data: matches, error: matchErr } = await supabase
    .from('matches')
    .select('home_team_id, away_team_id')
    .eq('season_id', season.id);

  if (matchErr || !matches?.length) {
    console.log(`[db] no matches found for Süper Lig season ${season.year} (${matchErr?.message ?? ''})`);
    return null;
  }

  const teamIds = [...new Set(matches.flatMap((m) => [m.home_team_id, m.away_team_id]))];
  const { data: teams } = await supabase.from('teams').select('id, name').in('id', teamIds);
  return teams ?? [];
}

async function sampleStatsQuality(events) {
  const finished = events.filter((e) => e.status === 'finished');
  const sample = finished.slice(0, 5);

  if (!sample.length) {
    console.log('[stats] no finished matches in this season to sample');
    return;
  }

  const subResources = ['stats', 'lineups', 'incidents', 'h2h', 'prediction'];
  const tally = Object.fromEntries(subResources.map((r) => [r, 0]));

  for (const event of sample) {
    for (const resource of subResources) {
      try {
        const data = await bsdFetch(`/events/${event.id}/${resource}/`);
        const populated = data && (Array.isArray(data) ? data.length > 0 : Object.keys(data).length > 0);
        if (populated) tally[resource]++;
      } catch (err) {
        console.log(`[stats] event ${event.id} /${resource}/ -> error: ${err.message}`);
      }
    }
  }

  console.log(`\n[stats] sub-resource population on ${sample.length} sampled finished matches:`);
  for (const resource of subResources) {
    console.log(`  /${resource}/: ${tally[resource]}/${sample.length}`);
  }
}

// ── Main ─────────────────────────────────────────────────────

async function main() {
  console.log('=== BSD Phase 0 Pilot — Süper Lig ===\n');

  await discoverAuth();

  const league = await findSuperLig();
  if (!league) {
    console.error('\nSüper Lig not found in /leagues/ for Turkey/Türkiye. Stopping here — go/no-go: NO.');
    return;
  }
  console.log(`\n[league] found: id=${league.id} name="${league.name}" country=${league.country} active=${league.is_active}`);
  console.log(`[league] current_season (embedded):`, league.current_season);

  const seasonsRaw = await bsdFetch(`/leagues/${league.id}/seasons/`);
  console.log(`\n[seasons] raw response:`, JSON.stringify(seasonsRaw).slice(0, 1000));
  const seasons = Array.isArray(seasonsRaw) ? seasonsRaw : seasonsRaw?.results ?? seasonsRaw?.seasons ?? [];
  console.log(`[seasons] ${seasons.length} season(s) on file:`);
  for (const s of seasons) {
    console.log(`  id=${s.id} ${s.name ?? ''} (${s.start_date} -> ${s.end_date}) current=${s.is_current}`);
  }

  const currentSeason = league.current_season ?? seasons.find((s) => s.is_current) ?? seasons[0];
  if (!currentSeason) {
    console.error('\nNo seasons available for Süper Lig. Go/no-go: NO.');
    return;
  }
  console.log(`\n[season] using id=${currentSeason.id} (${currentSeason.start_date} -> ${currentSeason.end_date})`);

  const events = await getEvents(league.id, currentSeason.id);
  const statusCounts = events.reduce((acc, e) => {
    acc[e.status] = (acc[e.status] ?? 0) + 1;
    return acc;
  }, {});
  console.log(`\n[events] season ${currentSeason.id}: ${events.length} matches`);
  console.log('  status breakdown:', statusCounts);

  const bsdTeams = await getBsdTeams(league.id);
  console.log(`\n[teams] BSD lists ${bsdTeams.length} teams for this league:`);
  console.log('  ' + bsdTeams.map((t) => t.name).join(', '));

  const ourTeams = await getOurSuperLigTeams();
  if (ourTeams) {
    const bsdNorm = new Set(bsdTeams.map((t) => normalizeTeamName(t.name)));
    const matched = ourTeams.filter((t) => bsdNorm.has(normalizeTeamName(t.name)));
    const unmatched = ourTeams.filter((t) => !bsdNorm.has(normalizeTeamName(t.name)));
    console.log(`\n[match-rate] ${matched.length}/${ourTeams.length} of our Süper Lig teams matched by name in BSD`);
    if (unmatched.length) {
      console.log('  unmatched:', unmatched.map((t) => t.name).join(', '));
      for (const team of unmatched) {
        const candidates = [team.name.split(' ')[0], team.name.replace(/spor$/i, '')];
        for (const searchName of [...new Set(candidates)]) {
          const result = await bsdFetch('/teams/', { name: searchName, limit: 10 });
          const hits = Array.isArray(result) ? result : result.results ?? [];
          console.log(`  [lookup] "${team.name}" -> /teams/?name=${searchName}: ${hits.map((h) => `${h.name} (id=${h.id})`).join(', ') || 'no hits'}`);
          if (hits.length) break;
        }
      }
    }
  } else {
    console.log('\n[match-rate] skipped — could not load our Süper Lig teams from Supabase (see [db] messages above)');
  }

  await sampleStatsQuality(events);

  console.log('\n=== Pilot done. Review the numbers above against the Faz 0 go/no-go criteria. ===');
}

main().catch((err) => {
  console.error('\nPilot failed:', err);
  process.exit(1);
});
