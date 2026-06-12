// ============================================================
// BSD (sports.bzzoiro.com) — Faz 1 sync
//
// Usage:
//   node scripts/bsd-sync.js --mode=inspect [--league=super-lig]
//     Dumps a league's seasons in our DB + match counts per season.
//
//   node scripts/bsd-sync.js --mode=find-leagues
//     Looks up BSD league ids for all leagues in LEAGUES below.
//
//   node scripts/bsd-sync.js --mode=season --year=2025 [--league=super-lig]
//     Imports/updates one season's matches (+ teams) from BSD into our
//     `seasons`/`teams`/`matches` tables, keyed by bsd_event_id / bsd_team_id.
//     Creates the `seasons` row if it doesn't exist yet.
//
//   node scripts/bsd-sync.js --mode=enrich --year=2025 [--league=super-lig] [--limit=N]
//     For matches in that season already linked to a bsd_event_id, fetches
//     /lineups/, /incidents/, /h2h/, /prediction/, /stats/ and upserts them
//     into bsd_match_data.
//
//   node scripts/bsd-sync.js --mode=verify-enrich --year=2025 [--league=super-lig] [--limit=N]
//     Spot-checks bsd_match_data rows for a season.
//
//   node scripts/bsd-sync.js --mode=debug-seasons --year=2022 [--league=super-lig]
//     Lists BSD season ids for a league and event counts per candidate season.
//
//   node scripts/bsd-sync.js --mode=backfill --years=2024,2023,2022 [--league=super-lig]
//     Runs season + enrich for each year in order.
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// ── League registry ──────────────────────────────────────────
// bsdLeagueId: from --mode=find-leagues. apiFootballId: used to look up our
// `competitions` row. country: used when auto-creating new `teams` rows
// (null for international competitions where teams span countries).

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
  'conference-league':        { bsdLeagueId: null, apiFootballId: 848, country: null },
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

async function getLeague(slug) {
  const cfg = LEAGUES[slug];
  if (!cfg) throw new Error(`Unknown --league=${slug}. Known: ${Object.keys(LEAGUES).join(', ')}`);
  if (cfg.bsdLeagueId == null) throw new Error(`League "${slug}" has no BSD coverage (no league id found).`);

  const { data: comp, error } = await supabase
    .from('competitions')
    .select('id, name')
    .eq('api_football_id', cfg.apiFootballId)
    .single();
  if (error || !comp) {
    throw new Error(
      `No competitions row for "${slug}" (api_football_id=${cfg.apiFootballId}). ` +
      `Add it to the competitions table first.`
    );
  }

  return { slug, competitionId: comp.id, competitionName: comp.name, ...cfg };
}

// ── BSD client ──────────────────────────────────────────────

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

// ── Helpers ──────────────────────────────────────────────────

// PostgREST caps unranged selects at 1000 rows — page through everything.
async function fetchAllRows(table, select) {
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

function normalizeTeamName(name) {
  return name
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // strip accents
    .replace(/\b(fc|fk|sk|ac|cf|sc|jk|afc|club|de|caykur|spor kulübü)\b/g, '')
    .replace(/spor\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const STATUS_MAP = {
  notstarted: 'scheduled',
  '1st_half': 'live',
  '2nd_half': 'live',
  inprogress: 'live',
  extratime: 'live',
  halftime: 'halftime',
  finished: 'finished',
  aet: 'finished',
  penalties: 'finished',
  postponed: 'postponed',
  cancelled: 'cancelled',
};

// ── Inspect ──────────────────────────────────────────────────

async function inspect(league) {
  const { data: seasons, error } = await supabase
    .from('seasons')
    .select('id, year, current')
    .eq('competition_id', league.competitionId)
    .order('year', { ascending: false });

  if (error) throw error;

  console.log(`[seasons] ${seasons.length} row(s) for ${league.competitionName}:`);
  for (const s of seasons) {
    const { count } = await supabase
      .from('matches')
      .select('id', { count: 'exact', head: true })
      .eq('season_id', s.id);
    console.log(`  id=${s.id} year=${s.year} current=${s.current} matches=${count}`);
  }
}

// ── Find leagues (for expanding beyond Süper Lig) ────────────

const LEAGUE_CANDIDATES = [
  { slug: 'premier-league',    countries: ['England'],     pattern: /^premier league$/i },
  { slug: 'la-liga',           countries: ['Spain'],        pattern: /la\s*liga/i },
  { slug: 'bundesliga',        countries: ['Germany'],      pattern: /^bundesliga$/i },
  { slug: 'serie-a',           countries: ['Italy'],        pattern: /^serie a$/i },
  { slug: 'ligue-1',           countries: ['France'],       pattern: /^ligue 1/i },
  { slug: 'eredivisie',        countries: ['Netherlands'],  pattern: /eredivisie/i },
  { slug: 'liga-portugal',     countries: ['Portugal'],     pattern: /liga portugal|primeira liga/i },
  { slug: 'champions-league',  countries: ['World', 'Europe', 'International'], pattern: /champions league/i },
  { slug: 'europa-league',     countries: ['World', 'Europe', 'International'], pattern: /europa league/i },
  { slug: 'conference-league', countries: ['World', 'Europe', 'International'], pattern: /conference league/i },
  { slug: 'world-cup',         countries: ['World', 'International'], pattern: /world cup/i },
  { slug: 'belgium-pro-league', countries: ['Belgium'],     pattern: /pro league/i },
  { slug: 'saudi-pro-league',   countries: ['Saudi Arabia'], pattern: /pro league/i },
  { slug: 'championship',       countries: ['England'],     pattern: /championship/i },
  { slug: 'greece-super-league', countries: ['Greece'],     pattern: /super league/i },
  { slug: 'j1-league',          countries: ['Japan'],       pattern: /j1\s*league/i },
  { slug: 'brasileirao',        countries: ['Brazil'],      pattern: /serie a|brasileir/i },
  { slug: 'norway-eliteserien', countries: ['Norway'],      pattern: /eliteserien/i },
  { slug: 'finland-veikkausliiga', countries: ['Finland'],  pattern: /veikkausliiga/i },
  { slug: 'sweden-allsvenskan', countries: ['Sweden'],      pattern: /allsvenskan/i },
  { slug: 'switzerland-super-league', countries: ['Switzerland'], pattern: /super league/i },
];

async function findLeagues() {
  const { data: comps } = await supabase.from('competitions').select('id, name, api_football_id');
  console.log('[db] our competitions:');
  for (const c of comps ?? []) console.log(`  id=${c.id} name="${c.name}" api_football_id=${c.api_football_id}`);

  for (const cand of LEAGUE_CANDIDATES) {
    console.log(`\n[find] ${cand.slug}:`);
    const seen = new Set();
    for (const country of cand.countries) {
      const res = await bsdFetch('/leagues/', { country, limit: 200 });
      const list = Array.isArray(res) ? res : res.results ?? [];
      const matches = list.filter((l) => cand.pattern.test(l.name) && !seen.has(l.id));
      for (const l of matches) {
        seen.add(l.id);
        console.log(`  id=${l.id} name="${l.name}" country=${l.country} active=${l.is_active} current_season=${JSON.stringify(l.current_season)}`);
      }
      if (!matches.length) console.log(`  (no match in country="${country}")`);
    }
  }
}

// ── Team resolution ──────────────────────────────────────────

async function resolveTeam(bsdTeam, country, ourTeamsByNorm, ourTeamsByBsdId) {
  const existingByBsdId = ourTeamsByBsdId.get(bsdTeam.id);
  if (existingByBsdId) return existingByBsdId;

  const norm = normalizeTeamName(bsdTeam.name);
  const existingByName = ourTeamsByNorm.get(norm);
  if (existingByName) {
    await supabase.from('teams').update({ bsd_team_id: bsdTeam.id }).eq('id', existingByName.id);
    ourTeamsByBsdId.set(bsdTeam.id, existingByName.id);
    return existingByName.id;
  }

  const { data: created, error } = await supabase
    .from('teams')
    .insert({ name: bsdTeam.name, country, bsd_team_id: bsdTeam.id })
    .select('id')
    .single();
  if (error) throw error;

  console.log(`  [teams] created new team "${bsdTeam.name}" (bsd_team_id=${bsdTeam.id})`);
  ourTeamsByBsdId.set(bsdTeam.id, created.id);
  ourTeamsByNorm.set(norm, { id: created.id, name: bsdTeam.name });
  return created.id;
}

// ── Debug: BSD season ids ───────────────────────────────────

async function debugSeasons(league, year) {
  const bsdSeasons = await bsdFetch(`/leagues/${league.bsdLeagueId}/seasons/`);
  console.log(`[debug] ${bsdSeasons.seasons.length} season(s) on file for league ${league.bsdLeagueId}:`);
  for (const s of bsdSeasons.seasons) {
    console.log(`  id=${s.id} year=${s.year} name="${s.name}"`);
  }

  const candidates = bsdSeasons.seasons.filter((s) => s.year === year);
  console.log(`\n[debug] candidate(s) for year=${year}: ${candidates.map((s) => s.id).join(', ') || '(none)'}`);
  for (const s of candidates) {
    const page = await bsdFetch('/events/', { league_id: league.bsdLeagueId, season_id: s.id, limit: 5 });
    const items = Array.isArray(page) ? page : page.results ?? [];
    const total = Array.isArray(page) ? items.length : page.count ?? items.length;
    console.log(`  season_id=${s.id}: ${total} event(s) total, sample=${items.map((e) => e.id).join(', ')}`);
  }
}

// ── Season import ────────────────────────────────────────────

async function getOrCreateSeason(league, year, bsdSeason) {
  const { data: existing } = await supabase
    .from('seasons')
    .select('id, year, current')
    .eq('competition_id', league.competitionId)
    .eq('year', String(year))
    .maybeSingle();
  if (existing) return existing;

  const { data: created, error } = await supabase
    .from('seasons')
    .insert({ competition_id: league.competitionId, year: String(year), current: !!bsdSeason.is_current })
    .select('id, year, current')
    .single();
  if (error) throw error;

  console.log(`  [seasons] created season row for ${league.competitionName} ${year} (current=${created.current})`);
  return created;
}

async function syncSeason(league, year) {
  const bsdSeasons = await bsdFetch(`/leagues/${league.bsdLeagueId}/seasons/`);
  const bsdSeason = bsdSeasons.seasons.find((s) => s.year === year);
  if (!bsdSeason) throw new Error(`BSD has no season for ${league.slug} year=${year}`);

  const season = await getOrCreateSeason(league, year, bsdSeason);

  console.log(`[season] our season ${season.id} <-> BSD season ${bsdSeason.id} (${bsdSeason.name})`);

  const events = await bsdFetchAll('/events/', { league_id: league.bsdLeagueId, season_id: bsdSeason.id });
  console.log(`[events] ${events.length} events fetched from BSD`);

  // Some leagues (Belgian Pro League) restart round_number at 1 for the
  // play-off phase with round_name still empty — those events must not be
  // labeled "Regular Season - N" or they collide with the real rounds 1..N.
  // Play-off events are the small-numbered rounds kicking off after the
  // season's final regular round.
  const playoffEvents = new Set();
  if (league.country) {
    const numbered = events.filter((e) => !e.round_name && e.round_number != null && e.event_date);
    if (numbered.length > 0) {
      const maxRound = Math.max(...numbered.map((e) => e.round_number));
      const lastRegular = Math.max(
        ...numbered.filter((e) => e.round_number === maxRound).map((e) => new Date(e.event_date).getTime())
      );
      for (const e of numbered) {
        if (e.round_number < maxRound && new Date(e.event_date).getTime() > lastRegular) playoffEvents.add(e.id);
      }
    }
  }

  const ourTeams = await fetchAllRows('teams', 'id, name, bsd_team_id');
  const ourTeamsByNorm = new Map(ourTeams.map((t) => [normalizeTeamName(t.name), t]));
  const ourTeamsByBsdId = new Map(ourTeams.filter((t) => t.bsd_team_id != null).map((t) => [t.bsd_team_id, t.id]));

  // Matches already in this season without a bsd_event_id (e.g. imported by
  // scripts/sync.js from API-Football). If a BSD event matches one of these
  // by team pair + kickoff time, update that row instead of inserting a new
  // one — otherwise we'd create a duplicate that's missing venue etc.
  const { data: existingMatches } = await supabase
    .from('matches')
    .select('id, home_team_id, away_team_id, kickoff_at')
    .eq('season_id', season.id)
    .is('bsd_event_id', null);
  const MS_48H = 48 * 60 * 60 * 1000;

  let upserted = 0;
  for (const event of events) {
    const homeTeamId = await resolveTeam(
      { id: event.home_team_id, name: event.home_team },
      league.country,
      ourTeamsByNorm,
      ourTeamsByBsdId
    );
    const awayTeamId = await resolveTeam(
      { id: event.away_team_id, name: event.away_team },
      league.country,
      ourTeamsByNorm,
      ourTeamsByBsdId
    );

    if (homeTeamId === awayTeamId) {
      console.log(
        `  [skip] event ${event.id} (${event.event_date}): home "${event.home_team}" (bsd_id=${event.home_team_id}) ` +
        `and away "${event.away_team}" (bsd_id=${event.away_team_id}) resolved to the same team ${homeTeamId} — skipping`
      );
      continue;
    }

    const matchFields = {
      home_score: event.home_score,
      away_score: event.away_score,
      status: STATUS_MAP[event.status] ?? 'scheduled',
      kickoff_at: event.event_date,
      // BSD often sends round_name as '' (not null) alongside a valid
      // round_number — `||` so empty strings fall through to the number.
      round: event.round_name || (event.round_number != null
        ? (playoffEvents.has(event.id)
          ? `Play-offs - ${event.round_number}`
          : league.country ? `Regular Season - ${event.round_number}` : `Round ${event.round_number}`)
        : null),
      bsd_event_id: event.id,
    };

    // Look for an existing API-Football-sourced row for this fixture
    const eventTime = new Date(event.event_date).getTime();
    const existing = existingMatches.find(
      (m) =>
        m.home_team_id === homeTeamId &&
        m.away_team_id === awayTeamId &&
        Math.abs(new Date(m.kickoff_at).getTime() - eventTime) <= MS_48H
    );

    let error;
    if (existing) {
      ({ error } = await supabase.from('matches').update(matchFields).eq('id', existing.id));
      existingMatches.splice(existingMatches.indexOf(existing), 1);
    } else {
      ({ error } = await supabase.from('matches').upsert({
        season_id: season.id,
        home_team_id: homeTeamId,
        away_team_id: awayTeamId,
        ...matchFields,
      }, { onConflict: 'bsd_event_id' }));
    }

    if (error) throw error;
    upserted++;
  }

  console.log(`[matches] ${upserted} upserted for ${league.competitionName} (${bsdSeason.name})`);
}

// ── Enrichment ───────────────────────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function enrichSeason(league, year, limit) {
  const { data: season, error: seasonErr } = await supabase
    .from('seasons')
    .select('id')
    .eq('competition_id', league.competitionId)
    .eq('year', String(year))
    .single();
  if (seasonErr || !season) throw new Error(`No seasons row for ${league.competitionName} year=${year}`);

  let query = supabase
    .from('matches')
    .select('id, bsd_event_id, home_team_id, away_team_id')
    .eq('season_id', season.id)
    .not('bsd_event_id', 'is', null)
    .order('kickoff_at', { ascending: true });
  if (limit) query = query.limit(limit);

  const { data: matches, error } = await query;
  if (error) throw error;

  const { data: existing } = await supabase
    .from('bsd_match_data')
    .select('match_id')
    .in('match_id', matches.map((m) => m.id));
  const done = new Set((existing ?? []).map((e) => e.match_id));
  const toFetch = matches.filter((m) => !done.has(m.id));

  console.log(`[enrich] ${toFetch.length} match(es) to enrich (${matches.length - toFetch.length} already cached)`);

  let count = 0;
  for (const match of toFetch) {
    const id = match.bsd_event_id;
    const [lineups, incidents, h2h, prediction, stats] = await Promise.all([
      bsdFetch(`/events/${id}/lineups/`).catch((e) => ({ error: e.message })),
      bsdFetch(`/events/${id}/incidents/`).catch((e) => ({ error: e.message })),
      bsdFetch(`/events/${id}/h2h/`).catch((e) => ({ error: e.message })),
      bsdFetch(`/events/${id}/prediction/`).catch((e) => ({ error: e.message })),
      bsdFetch(`/events/${id}/stats/`).catch((e) => ({ error: e.message })),
    ]);

    const { error: upsertErr } = await supabase.from('bsd_match_data').upsert({
      match_id: match.id,
      lineups,
      incidents,
      h2h,
      prediction,
      stats,
      fetched_at: new Date().toISOString(),
    }, { onConflict: 'match_id' });
    if (upsertErr) throw upsertErr;

    count++;
    if (count % 20 === 0) console.log(`[enrich] ${count}/${toFetch.length} done`);
    await sleep(150);
  }

  console.log(`[enrich] done — ${count} match(es) enriched`);
}

// ── Verify enrichment ────────────────────────────────────────

async function verifyEnrich(league, year, limit) {
  const { data: season } = await supabase
    .from('seasons')
    .select('id')
    .eq('competition_id', league.competitionId)
    .eq('year', String(year))
    .single();

  const { data: matches } = await supabase
    .from('matches')
    .select('id, kickoff_at, status, home_team_id, away_team_id, bsd_match_data(*)')
    .eq('season_id', season.id)
    .not('bsd_event_id', 'is', null)
    .order('kickoff_at', { ascending: true })
    .limit(limit ?? 5);

  for (const m of matches) {
    const d = Array.isArray(m.bsd_match_data) ? m.bsd_match_data[0] : m.bsd_match_data;
    if (!d) {
      console.log(`${m.id} (${m.status}, ${m.kickoff_at}) -> no bsd_match_data row`);
      continue;
    }
    const summary = ['lineups', 'incidents', 'h2h', 'prediction', 'stats'].map((field) => {
      const v = d[field];
      if (v?.error) return `${field}=ERROR(${v.error})`;
      const populated = Array.isArray(v) ? v.length > 0 : v && Object.keys(v).length > 0;
      return `${field}=${populated ? 'ok' : 'empty'}`;
    });
    console.log(`${m.id} (${m.status}, ${m.kickoff_at}) -> ${summary.join(', ')}`);
  }
}

// ── Dump raw enrichment data for one match (design aid) ──────

async function dumpMatch(league, year) {
  const { data: season } = await supabase
    .from('seasons')
    .select('id')
    .eq('competition_id', league.competitionId)
    .eq('year', String(year))
    .single();

  const { data: match } = await supabase
    .from('matches')
    .select('id, kickoff_at, status, bsd_match_data(*)')
    .eq('season_id', season.id)
    .eq('status', 'finished')
    .not('bsd_event_id', 'is', null)
    .order('kickoff_at', { ascending: false })
    .limit(1)
    .single();

  const d = Array.isArray(match.bsd_match_data) ? match.bsd_match_data[0] : match.bsd_match_data;
  if (!d) {
    console.log('No bsd_match_data for the latest finished match — run --mode=enrich first.');
    return;
  }
  console.log(JSON.stringify({ stats: d.stats, incidents: d.incidents, lineups: d.lineups }, null, 2));
}

// ── Main ─────────────────────────────────────────────────────

const mode = process.argv.find((a) => a.startsWith('--mode='))?.split('=')[1] ?? 'inspect';
const leagueArg = process.argv.find((a) => a.startsWith('--league='))?.split('=')[1] ?? 'super-lig';
const leaguesArg = process.argv.find((a) => a.startsWith('--leagues='))?.split('=')[1];
const yearArg = process.argv.find((a) => a.startsWith('--year='))?.split('=')[1];
const yearsArg = process.argv.find((a) => a.startsWith('--years='))?.split('=')[1];
const limitArg = process.argv.find((a) => a.startsWith('--limit='))?.split('=')[1];

if (mode === 'find-leagues') {
  await findLeagues();
} else if (mode === 'inspect') {
  await inspect(await getLeague(leagueArg));
} else if (mode === 'season') {
  if (!yearArg) throw new Error('--year=YYYY is required for --mode=season');
  await syncSeason(await getLeague(leagueArg), parseInt(yearArg, 10));
} else if (mode === 'enrich') {
  if (!yearArg) throw new Error('--year=YYYY is required for --mode=enrich');
  await enrichSeason(await getLeague(leagueArg), parseInt(yearArg, 10), limitArg ? parseInt(limitArg, 10) : null);
} else if (mode === 'verify-enrich') {
  if (!yearArg) throw new Error('--year=YYYY is required for --mode=verify-enrich');
  await verifyEnrich(await getLeague(leagueArg), parseInt(yearArg, 10), limitArg ? parseInt(limitArg, 10) : null);
} else if (mode === 'dump') {
  if (!yearArg) throw new Error('--year=YYYY is required for --mode=dump');
  await dumpMatch(await getLeague(leagueArg), parseInt(yearArg, 10));
} else if (mode === 'debug-seasons') {
  if (!yearArg) throw new Error('--year=YYYY is required for --mode=debug-seasons');
  await debugSeasons(await getLeague(leagueArg), parseInt(yearArg, 10));
} else if (mode === 'backfill') {
  if (!yearsArg) throw new Error('--years=YYYY,YYYY,... is required for --mode=backfill');
  const slugs = leaguesArg ? leaguesArg.split(',').map((s) => s.trim()) : [leagueArg];
  const years = yearsArg.split(',').map((y) => parseInt(y.trim(), 10));
  for (const slug of slugs) {
    let league;
    try {
      league = await getLeague(slug);
    } catch (e) {
      console.log(`\n### ${slug}: ${e.message} — skipping league`);
      continue;
    }
    for (const year of years) {
      try {
        console.log(`\n=== ${league.competitionName} ${year} — sync ===`);
        await syncSeason(league, year);
        console.log(`\n=== ${league.competitionName} ${year} — enrich ===`);
        await enrichSeason(league, year, null);
      } catch (e) {
        console.log(`\n### ${league.competitionName} ${year}: ${e.message} — skipping season`);
      }
    }
  }
} else {
  console.error(`Unknown mode: ${mode}. Use --mode=inspect|find-leagues|season|enrich|verify-enrich|debug-seasons --year=YYYY|backfill --years=Y1,Y2,... [--league=slug|--leagues=slug1,slug2,...] [--limit=N]`);
  process.exit(1);
}
