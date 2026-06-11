// ============================================================
// BSD (sports.bzzoiro.com) — Faz 1 sync
//
// Usage:
//   node scripts/bsd-sync.js --mode=inspect
//     Dumps Süper Lig seasons in our DB + match counts per season.
//
//   node scripts/bsd-sync.js --mode=season --year=2025
//     Imports/updates one Süper Lig season's matches (+ teams) from BSD
//     into our `seasons`/`teams`/`matches` tables, keyed by bsd_event_id /
//     bsd_team_id. Run scripts/migrate-bsd.sql first.
//
//   node scripts/bsd-sync.js --mode=enrich --year=2025
//     For matches in that season already linked to a bsd_event_id, fetches
//     /lineups/, /incidents/, /h2h/, /prediction/, /stats/ and upserts them
//     into bsd_match_data.
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const SUPER_LIG_COMPETITION_ID = 'eb055469-62df-4be0-b6b4-e31195c54d4e';
const BSD_LEAGUE_ID = 11; // Trendyol Süper Lig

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

function normalizeTeamName(name) {
  return name
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // strip accents
    .replace(/\b(fc|fk|sk|ac|cf|sc|jk|caykur|spor kulübü)\b/g, '')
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

async function inspect() {
  const { data: seasons, error } = await supabase
    .from('seasons')
    .select('id, year, current')
    .eq('competition_id', SUPER_LIG_COMPETITION_ID)
    .order('year', { ascending: false });

  if (error) throw error;

  console.log(`[seasons] ${seasons.length} row(s) for Süper Lig:`);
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

async function resolveTeam(bsdTeam, ourTeamsByNorm, ourTeamsByBsdId) {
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
    .insert({ name: bsdTeam.name, country: 'Turkey', bsd_team_id: bsdTeam.id })
    .select('id')
    .single();
  if (error) throw error;

  console.log(`  [teams] created new team "${bsdTeam.name}" (bsd_team_id=${bsdTeam.id})`);
  ourTeamsByBsdId.set(bsdTeam.id, created.id);
  ourTeamsByNorm.set(norm, { id: created.id, name: bsdTeam.name });
  return created.id;
}

// ── Debug: BSD season ids ───────────────────────────────────

async function debugSeasons(year) {
  const bsdSeasons = await bsdFetch(`/leagues/${BSD_LEAGUE_ID}/seasons/`);
  console.log(`[debug] ${bsdSeasons.seasons.length} season(s) on file for league ${BSD_LEAGUE_ID}:`);
  for (const s of bsdSeasons.seasons) {
    console.log(`  id=${s.id} year=${s.year} name="${s.name}"`);
  }

  const candidates = bsdSeasons.seasons.filter((s) => s.year === year);
  console.log(`\n[debug] candidate(s) for year=${year}: ${candidates.map((s) => s.id).join(', ') || '(none)'}`);
  for (const s of candidates) {
    const page = await bsdFetch('/events/', { league_id: BSD_LEAGUE_ID, season_id: s.id, limit: 5 });
    const items = Array.isArray(page) ? page : page.results ?? [];
    const total = Array.isArray(page) ? items.length : page.count ?? items.length;
    console.log(`  season_id=${s.id}: ${total} event(s) total, sample=${items.map((e) => e.id).join(', ')}`);
  }
}

// ── Season import ────────────────────────────────────────────

async function syncSeason(year) {
  const { data: season, error: seasonErr } = await supabase
    .from('seasons')
    .select('id, year')
    .eq('competition_id', SUPER_LIG_COMPETITION_ID)
    .eq('year', String(year))
    .single();
  if (seasonErr || !season) {
    throw new Error(`No seasons row for Süper Lig year=${year}. Run scripts/migrate-bsd.sql first.`);
  }

  const bsdSeasons = await bsdFetch(`/leagues/${BSD_LEAGUE_ID}/seasons/`);
  const bsdSeason = bsdSeasons.seasons.find((s) => s.year === year);
  if (!bsdSeason) throw new Error(`BSD has no season for year=${year}`);

  console.log(`[season] our season ${season.id} <-> BSD season ${bsdSeason.id} (${bsdSeason.name})`);

  const events = await bsdFetchAll('/events/', { league_id: BSD_LEAGUE_ID, season_id: bsdSeason.id });
  console.log(`[events] ${events.length} events fetched from BSD`);

  const { data: ourTeams } = await supabase.from('teams').select('id, name, bsd_team_id');
  const ourTeamsByNorm = new Map(ourTeams.map((t) => [normalizeTeamName(t.name), t]));
  const ourTeamsByBsdId = new Map(ourTeams.filter((t) => t.bsd_team_id != null).map((t) => [t.bsd_team_id, t.id]));

  let upserted = 0;
  for (const event of events) {
    const homeTeamId = await resolveTeam(
      { id: event.home_team_id, name: event.home_team },
      ourTeamsByNorm,
      ourTeamsByBsdId
    );
    const awayTeamId = await resolveTeam(
      { id: event.away_team_id, name: event.away_team },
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

    const { error } = await supabase.from('matches').upsert({
      season_id: season.id,
      home_team_id: homeTeamId,
      away_team_id: awayTeamId,
      home_score: event.home_score,
      away_score: event.away_score,
      status: STATUS_MAP[event.status] ?? 'scheduled',
      kickoff_at: event.event_date,
      round: event.round_name ?? (event.round_number ? `Round ${event.round_number}` : null),
      bsd_event_id: event.id,
    }, { onConflict: 'bsd_event_id' });

    if (error) throw error;
    upserted++;
  }

  console.log(`[matches] ${upserted} upserted for Süper Lig ${year}/${year + 1}`);
}

// ── Enrichment ───────────────────────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function enrichSeason(year, limit) {
  const { data: season, error: seasonErr } = await supabase
    .from('seasons')
    .select('id')
    .eq('competition_id', SUPER_LIG_COMPETITION_ID)
    .eq('year', String(year))
    .single();
  if (seasonErr || !season) throw new Error(`No seasons row for Süper Lig year=${year}`);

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

async function verifyEnrich(year, limit) {
  const { data: season } = await supabase
    .from('seasons')
    .select('id')
    .eq('competition_id', SUPER_LIG_COMPETITION_ID)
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

// ── Main ─────────────────────────────────────────────────────

const mode = process.argv.find((a) => a.startsWith('--mode='))?.split('=')[1] ?? 'inspect';
const yearArg = process.argv.find((a) => a.startsWith('--year='))?.split('=')[1];
const yearsArg = process.argv.find((a) => a.startsWith('--years='))?.split('=')[1];
const limitArg = process.argv.find((a) => a.startsWith('--limit='))?.split('=')[1];

if (mode === 'inspect') {
  await inspect();
} else if (mode === 'find-leagues') {
  await findLeagues();
} else if (mode === 'season') {
  if (!yearArg) throw new Error('--year=YYYY is required for --mode=season');
  await syncSeason(parseInt(yearArg, 10));
} else if (mode === 'enrich') {
  if (!yearArg) throw new Error('--year=YYYY is required for --mode=enrich');
  await enrichSeason(parseInt(yearArg, 10), limitArg ? parseInt(limitArg, 10) : null);
} else if (mode === 'verify-enrich') {
  if (!yearArg) throw new Error('--year=YYYY is required for --mode=verify-enrich');
  await verifyEnrich(parseInt(yearArg, 10), limitArg ? parseInt(limitArg, 10) : null);
} else if (mode === 'debug-seasons') {
  if (!yearArg) throw new Error('--year=YYYY is required for --mode=debug-seasons');
  await debugSeasons(parseInt(yearArg, 10));
} else if (mode === 'backfill') {
  if (!yearsArg) throw new Error('--years=YYYY,YYYY,... is required for --mode=backfill');
  const years = yearsArg.split(',').map((y) => parseInt(y.trim(), 10));
  for (const year of years) {
    console.log(`\n=== ${year}/${year + 1} — sync ===`);
    await syncSeason(year);
    console.log(`\n=== ${year}/${year + 1} — enrich ===`);
    await enrichSeason(year, null);
  }
} else {
  console.error(`Unknown mode: ${mode}. Use --mode=inspect|find-leagues|season|enrich|verify-enrich|debug-seasons --year=YYYY|backfill --years=Y1,Y2,... [--limit=N]`);
  process.exit(1);
}
