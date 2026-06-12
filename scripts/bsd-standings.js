// ============================================================
// Sync official league standings from BSD.
//
// Preferable to compute-standings.js (which derives tables from
// match results) because official standings include point
// deductions and league-specific tiebreakers.
//
// The exact BSD standings endpoint shape isn't documented in this
// repo, so the script probes a few likely paths and, with
// --inspect, dumps the raw response so the field mapping can be
// adjusted if needed.
//
// Usage:
//   node scripts/bsd-standings.js --league=championship --year=2025 --inspect
//     Prints the raw standings payload for one league season.
//
//   node scripts/bsd-standings.js --league=championship --year=2025
//     Dry run — shows the parsed table without writing.
//
//   node scripts/bsd-standings.js --league=championship --year=2025 --apply
//     Upserts into `standings` (overwrites existing rows for the season).
//
//   node scripts/bsd-standings.js --all --year=2025 [--apply]
//     Runs every league in the registry for that year.
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const BSD_BASE = 'https://sports.bzzoiro.com/api/v2';
const BSD_KEY = process.env.BIZZORIO_API_KEY;
const authHeaders = { Authorization: `Token ${BSD_KEY}` };

const apply = process.argv.includes('--apply');
const inspect = process.argv.includes('--inspect');
const all = process.argv.includes('--all');
const leagueArg = process.argv.find((a) => a.startsWith('--league='))?.split('=')[1];
const yearArg = process.argv.find((a) => a.startsWith('--year='))?.split('=')[1];

// Same registry as bsd-sync.js (league competitions only — no cups).
const LEAGUES = {
  'super-lig':                { bsdLeagueId: 11, apiFootballId: 203 },
  'premier-league':           { bsdLeagueId: 1,  apiFootballId: 39  },
  'la-liga':                  { bsdLeagueId: 3,  apiFootballId: 140 },
  'bundesliga':               { bsdLeagueId: 5,  apiFootballId: 78  },
  'serie-a':                  { bsdLeagueId: 4,  apiFootballId: 135 },
  'ligue-1':                  { bsdLeagueId: 6,  apiFootballId: 61  },
  'eredivisie':               { bsdLeagueId: 10, apiFootballId: 88  },
  'liga-portugal':            { bsdLeagueId: 2,  apiFootballId: 94  },
  'belgium-pro-league':       { bsdLeagueId: 14, apiFootballId: 144 },
  'saudi-pro-league':         { bsdLeagueId: 17, apiFootballId: 307 },
  'championship':             { bsdLeagueId: 12, apiFootballId: 40  },
  'greece-super-league':      { bsdLeagueId: 24, apiFootballId: 197 },
  'j1-league':                { bsdLeagueId: 49, apiFootballId: 98  },
  'brasileirao':              { bsdLeagueId: 9,  apiFootballId: 71  },
  'norway-eliteserien':       { bsdLeagueId: 54, apiFootballId: 103 },
  'finland-veikkausliiga':    { bsdLeagueId: 55, apiFootballId: 244 },
  'sweden-allsvenskan':       { bsdLeagueId: 26, apiFootballId: 113 },
  'switzerland-super-league': { bsdLeagueId: 15, apiFootballId: 207 },
};

async function bsdFetch(path, params = {}) {
  const url = new URL(`${BSD_BASE}${path}`);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  });
  const res = await fetch(url, { headers: authHeaders });
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${res.statusText}`);
  return res.json();
}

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

// Try likely endpoint shapes until one returns data.
async function fetchStandings(bsdLeagueId, bsdSeasonId) {
  const attempts = [
    { path: `/leagues/${bsdLeagueId}/standings/`, params: { season_id: bsdSeasonId } },
    { path: `/standings/`, params: { league_id: bsdLeagueId, season_id: bsdSeasonId } },
    { path: `/seasons/${bsdSeasonId}/standings/` , params: {} },
  ];
  for (const a of attempts) {
    try {
      const json = await bsdFetch(a.path, a.params);
      if (json) return { json, endpoint: a.path };
    } catch (e) {
      if (!String(e.message).includes('404')) throw e;
    }
  }
  return { json: null, endpoint: null };
}

// Pull the row array out of whatever envelope BSD uses.
function extractRows(json) {
  if (Array.isArray(json)) return json;
  for (const key of ['standings', 'results', 'rows', 'table', 'data']) {
    if (Array.isArray(json?.[key])) return json[key];
    // one level deeper (e.g. { standings: [{ rows: [...] }] })
    if (Array.isArray(json?.[key]?.[0]?.rows)) return json[key][0].rows;
  }
  return null;
}

// Same normalization as bsd-sync.js, so name-fallback resolution
// matches the way teams were merged (e.g. "Club Atlético de Madrid"
// resolves to our "Atletico Madrid" row).
function normalizeTeamName(name) {
  return name
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // strip accents
    .replace(/\b(fc|fk|sk|ac|cf|sc|jk|afc|club|de|caykur|spor kulübü)\b/g, '')
    .replace(/spor\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const pick = (row, ...keys) => {
  for (const k of keys) {
    if (row[k] != null) return row[k];
  }
  return null;
};

function mapRow(row) {
  const team = row.team ?? row;
  return {
    bsd_team_id: pick(team, 'id', 'team_id') ?? pick(row, 'team_id'),
    team_name: pick(team, 'name', 'team_name') ?? pick(row, 'team_name', 'team'),
    position: pick(row, 'position', 'rank', 'place'),
    played: pick(row, 'played', 'matches', 'games', 'matches_played') ?? 0,
    won: pick(row, 'wins', 'won', 'win') ?? 0,
    drawn: pick(row, 'draws', 'drawn', 'draw') ?? 0,
    lost: pick(row, 'losses', 'lost', 'loss') ?? 0,
    goals_for: pick(row, 'goals_for', 'scored', 'goals_scored', 'gf') ?? 0,
    goals_against: pick(row, 'goals_against', 'conceded', 'goals_conceded', 'ga') ?? 0,
    points: pick(row, 'points', 'pts') ?? 0,
    form: pick(row, 'form'),
  };
}

async function syncLeague(slug, year, teamsByBsdId, teamsByName) {
  const cfg = LEAGUES[slug];
  if (!cfg) throw new Error(`Unknown --league=${slug}. Known: ${Object.keys(LEAGUES).join(', ')}`);

  const { data: comp } = await supabase
    .from('competitions')
    .select('id, name')
    .eq('api_football_id', cfg.apiFootballId)
    .single();
  if (!comp) {
    console.log(`[skip] ${slug} — no competitions row`);
    return;
  }

  const { data: season } = await supabase
    .from('seasons')
    .select('id')
    .eq('competition_id', comp.id)
    .eq('year', String(year))
    .maybeSingle();
  if (!season) {
    console.log(`[skip] ${comp.name} ${year} — no seasons row in our DB`);
    return;
  }

  const bsdSeasons = await bsdFetch(`/leagues/${cfg.bsdLeagueId}/seasons/`);
  const bsdSeason = bsdSeasons.seasons.find((s) => String(s.year) === String(year));
  if (!bsdSeason) {
    console.log(`[skip] ${comp.name} ${year} — BSD has no season for this year`);
    return;
  }

  const { json, endpoint } = await fetchStandings(cfg.bsdLeagueId, bsdSeason.id);
  if (!json) {
    console.log(`[skip] ${comp.name} ${year} — no standings endpoint responded (tried 3 shapes)`);
    return;
  }

  if (inspect) {
    console.log(`[inspect] ${comp.name} ${year} via ${endpoint}:`);
    console.log(JSON.stringify(json, null, 2).slice(0, 4000));
    return;
  }

  // The endpoint may ignore season_id and return the current season —
  // verify the response is actually for the season we asked for.
  const returnedSeason = json.season;
  if (returnedSeason && returnedSeason.id !== bsdSeason.id) {
    console.log(
      `[skip] ${comp.name} ${year} — asked for BSD season ${bsdSeason.id} (${bsdSeason.name ?? year}) ` +
      `but endpoint returned season ${returnedSeason.id} ("${returnedSeason.name}"). Not writing wrong-season data.`
    );
    return;
  }

  const rawRows = extractRows(json);
  if (!rawRows || rawRows.length === 0) {
    console.log(`[skip] ${comp.name} ${year} — ${endpoint} responded but no row array found. Run with --inspect and share the output.`);
    return;
  }

  // Sanity check: BSD's table for some seasons is incomplete (e.g.
  // Süper Lig 24/25 ships 17 rows with Galatasaray and Fenerbahçe
  // missing, throwing off every total). Compare against how many teams
  // actually appear in our season's matches.
  // Count only regular-season matches — some seasons carry extra
  // matches (cup ties, play-offs) that would inflate the team count.
  const { data: seasonMatches } = await supabase
    .from('matches')
    .select('home_team_id, away_team_id, round, status')
    .eq('season_id', season.id)
    .limit(2000);
  const regularMatches = (seasonMatches ?? []).filter((m) => m.round?.startsWith('Regular Season'));
  const teamCount = new Set(regularMatches.flatMap((m) => [m.home_team_id, m.away_team_id])).size;
  if (teamCount > 0 && rawRows.length < teamCount) {
    console.log(
      `[skip] ${comp.name} ${year} — BSD table has ${rawRows.length} rows but our matches involve ${teamCount} teams. ` +
      `BSD data incomplete; use compute-standings.js for this season instead.`
    );
    return;
  }

  const mapped = rawRows.map(mapRow);

  // BSD merges two clubs into one standings row for some seasons
  // (Ligue 1 22/23 "Stade Rennais" played=76 pts=119 = Rennes+Reims;
  // Brasileirão 2023 "América Mineiro" = América+Atlético Mineiro).
  // No row can have played more games than the busiest team in our
  // own match data for the season (which includes play-off games).
  const playedCount = new Map();
  for (const m of seasonMatches ?? []) {
    if (m.status !== 'finished') continue;
    playedCount.set(m.home_team_id, (playedCount.get(m.home_team_id) ?? 0) + 1);
    playedCount.set(m.away_team_id, (playedCount.get(m.away_team_id) ?? 0) + 1);
  }
  const maxPlayed = Math.max(0, ...playedCount.values());
  const merged_ = maxPlayed > 0 ? mapped.filter((r) => r.played > maxPlayed + 2) : [];
  if (merged_.length > 0) {
    console.log(`[skip] ${comp.name} ${year} — BSD table contains merged-team row(s) (played > our max of ${maxPlayed}):`);
    for (const r of merged_) console.log(`    "${r.team_name}" played=${r.played} pts=${r.points}`);
    console.log('  Use compute-standings.js for this season instead.');
    return;
  }

  // Sanity check: no row can have more points than 3 per game played,
  // and W+D+L must equal games played. Failing rows mean we're reading
  // the wrong fields (or BSD's table for this season is corrupt) —
  // refuse to write rather than store impossible standings.
  const bogus = mapped.filter(
    (r) => r.points > r.played * 3 || (r.played > 0 && r.won + r.drawn + r.lost !== r.played)
  );
  if (bogus.length > 0) {
    console.log(`[skip] ${comp.name} ${year} — ${bogus.length} row(s) fail sanity checks (points > played*3 or W+D+L != played):`);
    for (const r of bogus.slice(0, 5)) {
      console.log(`    "${r.team_name}" played=${r.played} W/D/L=${r.won}/${r.drawn}/${r.lost} pts=${r.points}`);
    }
    console.log('  Run with --inspect and share the output.');
    return;
  }

  let resolved = 0;
  const upserts = [];
  for (const r of mapped) {
    const teamId =
      teamsByBsdId.get(r.bsd_team_id) ??
      teamsByName.get(normalizeTeamName(String(r.team_name ?? '')));
    if (!teamId) {
      console.log(`  [warn] could not resolve team "${r.team_name}" (bsd_team_id=${r.bsd_team_id}) — row skipped`);
      continue;
    }
    resolved++;
    upserts.push({
      season_id: season.id,
      team_id: teamId,
      position: r.position,
      played: r.played,
      won: r.won,
      drawn: r.drawn,
      lost: r.lost,
      goals_for: r.goals_for,
      goals_against: r.goals_against,
      goal_difference: r.goals_for - r.goals_against,
      points: r.points,
      form: r.form,
      updated_at: new Date().toISOString(),
    });
  }

  // rawRows isn't guaranteed to be ordered — report the actual position-1 row.
  const leader = mapped.find((r) => Number(r.position) === 1) ?? mapped[0];
  console.log(
    `[standings] ${comp.name} ${year} — BSD season "${returnedSeason?.name ?? bsdSeason.name ?? year}", ` +
    `${resolved}/${rawRows.length} rows resolved (leader: "${leader?.team_name}" ${leader?.points} pts)`
  );

  if (!apply) return;

  const { error } = await supabase.from('standings').upsert(upserts, { onConflict: 'season_id,team_id' });
  if (error) console.log(`  [error] upsert failed: ${error.message}`);
  else console.log(`  [ok] ${upserts.length} rows written`);
}

async function main() {
  if (!yearArg) throw new Error('Missing --year=YYYY');
  if (!all && !leagueArg) throw new Error('Pass --league=<slug> or --all');

  const teams = await fetchAllRows('teams', 'id, name, bsd_team_id');
  const teamsByBsdId = new Map(teams.filter((t) => t.bsd_team_id != null).map((t) => [t.bsd_team_id, t.id]));
  const teamsByName = new Map(teams.map((t) => [normalizeTeamName(t.name), t.id]));

  const slugs = all ? Object.keys(LEAGUES) : [leagueArg];
  for (const slug of slugs) {
    try {
      await syncLeague(slug, yearArg, teamsByBsdId, teamsByName);
    } catch (e) {
      console.log(`[error] ${slug}: ${e.message}`);
    }
  }

  if (!apply && !inspect) console.log('\nDry run — re-run with --apply to write standings.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
