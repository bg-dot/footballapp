// ============================================================
// FootLog — API-Football Sync Script
// Usage:
//   node scripts/sync.js --mode=fixtures   (daily, fetches upcoming/results)
//   node scripts/sync.js --mode=live       (every 60s during match hours)
//   node scripts/sync.js --mode=seed       (one-time historical seed)
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL    = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY    = process.env.SUPABASE_SERVICE_ROLE_KEY;
const API_FOOTBALL_KEY = process.env.API_FOOTBALL_KEY;
const API_BASE        = 'https://v3.football.api-sports.io';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// ── Helpers ────────────────────────────────────────────────

async function apiFetch(endpoint, params = {}) {
  const url = new URL(`${API_BASE}/${endpoint}`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));

  const res = await fetch(url, {
    headers: {
      'x-apisports-key': API_FOOTBALL_KEY,
    },
  });

  if (res.status === 429) throw new Error(`API-Football ${endpoint} failed: 429`);
  if (!res.ok) throw new Error(`API-Football ${endpoint} failed: ${res.status}`);
  const json = await res.json();

  if (json.errors && Object.keys(json.errors).length > 0) {
    throw new Error(`API-Football error: ${JSON.stringify(json.errors)}`);
  }

  console.log(`[api] ${endpoint} — ${json.results} results (${json.response?.length ?? 0} items)`);
  return json.response;
}

function mapStatus(apiStatus) {
  const map = {
    'TBD': 'scheduled', 'NS': 'scheduled',
    '1H': 'live', 'HT': 'halftime', '2H': 'live',
    'ET': 'live', 'P': 'live', 'BT': 'halftime',
    'FT': 'finished', 'AET': 'finished', 'PEN': 'finished',
    'PST': 'postponed', 'CANC': 'cancelled',
    'SUSP': 'postponed', 'INT': 'live', 'AWD': 'finished',
    'WO': 'finished',
  };
  return map[apiStatus] || 'scheduled';
}

// ── Sync: Teams ────────────────────────────────────────────

async function syncTeams(leagueApiId, season) {
  const teams = await apiFetch('teams', { league: leagueApiId, season });

  for (const item of teams) {
    const t = item.team;
    await supabase.from('teams').upsert({
      name:            t.name,
      short_name:      t.code,
      logo_url:        t.logo,
      country:         t.country,
      api_football_id: t.id,
    }, { onConflict: 'api_football_id' });
  }

  console.log(`[sync] teams for league ${leagueApiId} season ${season}: ${teams.length} upserted`);
}

// ── Sync: Fixtures (daily) ─────────────────────────────────

async function syncFixtures(competitionSlug, leagueApiId, season) {
  // Resolve competition + season IDs from our DB
  const { data: comp } = await supabase
    .from('competitions')
    .select('id')
    .eq('api_football_id', leagueApiId)
    .single();

  if (!comp) {
    console.warn(`[sync] competition not found for api_id ${leagueApiId}`);
    return;
  }

  // Ensure season row exists
  const { data: seasonRow } = await supabase
    .from('seasons')
    .upsert({ competition_id: comp.id, year: String(season), current: true },
             { onConflict: 'competition_id, year' })
    .select('id')
    .single();

  const fixtures = await apiFetch('fixtures', { league: leagueApiId, season });

  for (const f of fixtures) {
    // Upsert home team
    await supabase.from('teams').upsert({
      name: f.teams.home.name, logo_url: f.teams.home.logo,
      api_football_id: f.teams.home.id,
    }, { onConflict: 'api_football_id' });

    // Upsert away team
    await supabase.from('teams').upsert({
      name: f.teams.away.name, logo_url: f.teams.away.logo,
      api_football_id: f.teams.away.id,
    }, { onConflict: 'api_football_id' });

    // Resolve team UUIDs
    const { data: homeTeam } = await supabase
      .from('teams').select('id').eq('api_football_id', f.teams.home.id).single();
    const { data: awayTeam } = await supabase
      .from('teams').select('id').eq('api_football_id', f.teams.away.id).single();

    if (!homeTeam || !awayTeam) continue;

    await supabase.from('matches').upsert({
      season_id:       seasonRow.id,
      home_team_id:    homeTeam.id,
      away_team_id:    awayTeam.id,
      home_score:      f.goals.home,
      away_score:      f.goals.away,
      status:          mapStatus(f.fixture.status.short),
      kickoff_at:      new Date(f.fixture.date).toISOString(),
      venue:           f.fixture.venue?.name,
      round:           f.league.round,
      api_football_id: f.fixture.id,
    }, { onConflict: 'api_football_id' });
  }

  console.log(`[sync] fixtures for ${competitionSlug} ${season}: ${fixtures.length} upserted`);
}

// ── Sync: Live scores (every ~60s) ────────────────────────

async function syncLive() {
  // Poll matches already marked live, plus scheduled matches that kicked off
  // in the last 3h — with a daily fixtures sync a match never gets flipped to
  // 'live' unless we pick it up here at (or after) kickoff.
  const now = Date.now();
  const threeHoursAgo = new Date(now - 3 * 60 * 60 * 1000).toISOString();
  const nowIso = new Date(now).toISOString();

  const [{ data: inPlay }, { data: kickedOff }] = await Promise.all([
    supabase
      .from('matches')
      .select('id, api_football_id')
      .in('status', ['live', 'halftime']),
    supabase
      .from('matches')
      .select('id, api_football_id')
      .eq('status', 'scheduled')
      .gte('kickoff_at', threeHoursAgo)
      .lte('kickoff_at', nowIso),
  ]);

  const byId = new Map();
  for (const m of [...(inPlay ?? []), ...(kickedOff ?? [])]) {
    // Negative ids are football-data.org rows (see sync-fd.js) — not valid
    // API-Football fixture ids, so they must not be polled here.
    if (m.api_football_id && m.api_football_id > 0) byId.set(m.api_football_id, m);
  }
  const liveMatches = [...byId.values()];

  if (liveMatches.length === 0) {
    console.log('[live] no live or just-kicked-off matches in DB, skipping API call');
    return;
  }

  // Batch by fixture IDs (API supports comma-separated)
  const ids = liveMatches.map(m => m.api_football_id).join('-');
  const fixtures = await apiFetch('fixtures', { ids });

  for (const f of fixtures) {
    const match = liveMatches.find(m => m.api_football_id === f.fixture.id);
    if (!match) continue;

    // Build events array (goals + cards)
    const events = (f.events || []).map(e => ({
      minute:  e.time.elapsed,
      type:    e.type,        // 'Goal', 'Card', 'subst'
      detail:  e.detail,      // 'Normal Goal', 'Yellow Card', etc.
      player:  e.player?.name,
      team_id: e.team?.id,
    }));

    await supabase.from('live_match_state').upsert({
      match_id:   match.id,
      minute:     f.fixture.status.elapsed,
      home_score: f.goals.home  ?? 0,
      away_score: f.goals.away  ?? 0,
      status:     mapStatus(f.fixture.status.short),
      events,
      synced_at:  new Date().toISOString(),
    }, { onConflict: 'match_id' });

    // Also update main match status + score
    await supabase.from('matches').update({
      status:     mapStatus(f.fixture.status.short),
      home_score: f.goals.home,
      away_score: f.goals.away,
    }).eq('id', match.id);
  }

  console.log(`[live] updated ${fixtures.length} live matches`);
}

// ── Sync: Standings ───────────────────────────────────────

async function syncStandings(competitionSlug, leagueApiId, season) {
  const { data: comp } = await supabase
    .from('competitions')
    .select('id')
    .eq('api_football_id', leagueApiId)
    .single();
  if (!comp) { console.warn(`[standings] competition not found for ${competitionSlug}`); return; }

  const { data: seasonRow } = await supabase
    .from('seasons')
    .select('id')
    .eq('competition_id', comp.id)
    .eq('year', String(season))
    .single();
  if (!seasonRow) { console.warn(`[standings] season not found for ${competitionSlug} ${season}`); return; }

  const data = await apiFetch('standings', { league: leagueApiId, season });
  if (!data || !data[0]) { console.warn(`[standings] no data for ${competitionSlug}`); return; }

  const groups = data[0].league?.standings ?? [];
  let upserted = 0;

  for (const group of groups) {
    for (const entry of group) {
      const { data: team } = await supabase
        .from('teams')
        .select('id')
        .eq('api_football_id', entry.team.id)
        .single();
      if (!team) continue;

      await supabase.from('standings').upsert({
        season_id:       seasonRow.id,
        team_id:         team.id,
        group_name:      entry.group || null,
        position:        entry.rank,
        played:          entry.all.played,
        won:             entry.all.win,
        drawn:           entry.all.draw,
        lost:            entry.all.lose,
        goals_for:       entry.all.goals.for,
        goals_against:   entry.all.goals.against,
        goal_difference: entry.goalsDiff,
        points:          entry.points,
        form:            entry.form,
        updated_at:      new Date().toISOString(),
      }, { onConflict: 'season_id,team_id' });
      upserted++;
    }
  }

  console.log(`[standings] ${competitionSlug} ${season}: ${upserted} rows upserted`);
}

// ── Sync: Match statistics ────────────────────────────────

async function syncMatchStats(daysBack = 3) {
  const since = new Date();
  since.setDate(since.getDate() - daysBack);

  // Find finished matches from the last N days that have API-Football IDs and no stats yet
  const { data: matches } = await supabase
    .from('matches')
    .select('id, api_football_id')
    .eq('status', 'finished')
    .gt('api_football_id', 0)
    .gte('kickoff_at', since.toISOString());

  if (!matches || matches.length === 0) {
    console.log('[stats] no recent finished matches to sync');
    return;
  }

  // Filter out matches that already have stats
  const { data: existing } = await supabase
    .from('match_statistics')
    .select('match_id')
    .in('match_id', matches.map(m => m.id));

  const existingIds = new Set((existing ?? []).map(e => e.match_id));
  const toSync = matches.filter(m => !existingIds.has(m.id));

  console.log(`[stats] syncing ${toSync.length} matches (${matches.length - toSync.length} already cached)`);

  let synced = 0;
  for (const match of toSync) {
    try {
      const data = await apiFetch('fixtures/statistics', { fixture: match.api_football_id });
      if (!data || data.length < 1) continue;

      const extract = (teamData) => {
        const stats = {};
        for (const s of teamData.statistics ?? []) {
          if (s.value !== null) stats[s.type] = s.value;
        }
        return stats;
      };

      await supabase.from('match_statistics').upsert({
        match_id:   match.id,
        home:       extract(data[0]),
        away:       data[1] ? extract(data[1]) : {},
        fetched_at: new Date().toISOString(),
      }, { onConflict: 'match_id' });

      synced++;
      await new Promise(r => setTimeout(r, 800));
    } catch (err) {
      if (err.message.includes('429')) {
        console.log(`[stats] daily limit reached — ${synced} synced today, ${toSync.length - synced} remaining. Run again tomorrow.`);
        process.exit(0);
      }
      console.warn(`[stats] failed for fixture ${match.api_football_id}:`, err.message);
    }
  }

  console.log('[stats] done');
}

// ── Main ───────────────────────────────────────────────────

const COMPETITIONS = [
  { slug: 'premier-league',    apiId: 39  },
  { slug: 'la-liga',           apiId: 140 },
  { slug: 'bundesliga',        apiId: 78  },
  { slug: 'serie-a',           apiId: 135 },
  { slug: 'ligue-1',           apiId: 61  },
  { slug: 'super-lig',         apiId: 203 },
  { slug: 'eredivisie',        apiId: 88  },
  { slug: 'liga-portugal',     apiId: 94  },
  { slug: 'champions-league',  apiId: 2   },
  { slug: 'europa-league',     apiId: 3   },
  { slug: 'conference-league', apiId: 848 },
  { slug: 'world-cup',         apiId: 1   },
];

const seasonArg   = process.argv.find(a => a.startsWith('--season='))?.split('=')[1];
const CURRENT_SEASON = seasonArg ? parseInt(seasonArg, 10) : 2024; // API-Football free plan: 2022–2024

const mode        = process.argv.find(a => a.startsWith('--mode='))?.split('=')[1] ?? 'fixtures';
const compFilter  = process.argv.find(a => a.startsWith('--competition='))?.split('=')[1] ?? null;

const targetComps = compFilter
  ? COMPETITIONS.filter(c => c.slug === compFilter)
  : COMPETITIONS;

if (compFilter && targetComps.length === 0) {
  console.error(`Unknown competition slug: ${compFilter}`);
  console.error(`Valid slugs: ${COMPETITIONS.map(c => c.slug).join(', ')}`);
  process.exit(1);
}

if (mode === 'live') {
  await syncLive();

} else if (mode === 'fixtures') {
  // Daily sync — fetch fixtures for current season only
  // Spread calls to stay within 100 req/day limit
  for (const comp of targetComps) {
    await syncFixtures(comp.slug, comp.apiId, CURRENT_SEASON);
    await new Promise(r => setTimeout(r, 1200)); // ~1.2s between calls
  }

} else if (mode === 'seed') {
  // One-time historical seed — fetches multiple past seasons
  // WARNING: ~13 API calls per season. Stay within 100 req/day — split across days if seeding all 4 seasons.
  // After seeding, revert this array back to [2025] so future seed runs don't re-seed everything.
  const seasons = [2026];
  for (const season of seasons) {
    for (const comp of targetComps) {
      await syncFixtures(comp.slug, comp.apiId, season);
      await new Promise(r => setTimeout(r, 1500));
    }
  }

} else if (mode === 'standings') {
  for (const comp of targetComps) {
    await syncStandings(comp.slug, comp.apiId, CURRENT_SEASON);
    await new Promise(r => setTimeout(r, 1200));
  }

} else if (mode === 'stats') {
  const daysBack = parseInt(process.argv.find(a => a.startsWith('--days='))?.split('=')[1] ?? '3', 10);
  await syncMatchStats(daysBack);

} else {
  console.error(`Unknown mode: ${mode}. Use --mode=fixtures|live|seed|standings|stats`);
  process.exit(1);
}

console.log('[sync] done');
