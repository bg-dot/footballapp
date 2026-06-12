// ============================================================
// Find matches duplicated ACROSS season rows of the same
// competition — "season shifting".
//
// Symptom: season-team-report.js shows one team per season with
// ~2x the normal game count (Rennes in Ligue 1 2022/23/24, Parma
// in Serie A 2024, Samsunspor/Antalyaspor in Süper Lig, Hertha in
// Bundesliga 2022), yet find-duplicates.js and dedupe-matches.js
// see nothing — because the duplicate copy sits in a NEIGHBORING
// season row, and every dedupe script groups by season_id.
//
// Detection: same home & away team ids, kickoff within 36h, but
// DIFFERENT season rows of the same competition. Read-only —
// prints clusters plus which season row each copy lives in, and
// which copy looks misplaced (kickoff outside its season's
// July–June window).
//
// Usage:
//   node scripts/find-cross-season-duplicates.js
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const MS_36H = 36 * 60 * 60 * 1000;

async function fetchAll(table, select) {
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

// European seasons run July(year) .. June(year+1). Brazilian/Nordic
// leagues run roughly within the calendar year — both are accepted.
function kickoffFitsSeason(kickoff, year) {
  const t = new Date(kickoff);
  const y = Number(year);
  const eurStart = new Date(Date.UTC(y, 6, 1));        // 1 Jul Y
  const eurEnd = new Date(Date.UTC(y + 1, 6, 31));     // end Jul Y+1
  const calStart = new Date(Date.UTC(y, 0, 1));        // 1 Jan Y
  const calEnd = new Date(Date.UTC(y, 11, 31));        // 31 Dec Y
  return (t >= eurStart && t <= eurEnd) || (t >= calStart && t <= calEnd);
}

async function main() {
  const teams = await fetchAll('teams', 'id, name');
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  const seasons = await fetchAll('seasons', 'id, year, competition_id');
  const seasonById = new Map(seasons.map((s) => [s.id, s]));
  const competitions = await fetchAll('competitions', 'id, name');
  const compById = new Map(competitions.map((c) => [c.id, c]));

  console.log('Fetching all matches...');
  const matches = await fetchAll(
    'matches',
    'id, season_id, home_team_id, away_team_id, kickoff_at, status, round, api_football_id, bsd_event_id'
  );
  console.log(`${matches.length} matches total.\n`);

  // Group by fixture (home, away) ACROSS seasons.
  const byFixture = new Map();
  for (const m of matches) {
    if (!m.kickoff_at) continue;
    const key = `${m.home_team_id}|${m.away_team_id}`;
    if (!byFixture.has(key)) byFixture.set(key, []);
    byFixture.get(key).push(m);
  }

  let clusters = 0;
  const wrongSeasonCounts = new Map(); // season_id -> count of misplaced rows

  for (const rows of byFixture.values()) {
    if (rows.length < 2) continue;
    const sorted = [...rows].sort((a, b) => new Date(a.kickoff_at) - new Date(b.kickoff_at));
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (a.season_id === b.season_id) continue;
      if (new Date(b.kickoff_at) - new Date(a.kickoff_at) > MS_36H) continue;
      const sa = seasonById.get(a.season_id);
      const sb = seasonById.get(b.season_id);
      if (!sa || !sb || sa.competition_id !== sb.competition_id) continue;

      clusters++;
      const comp = compById.get(sa.competition_id);
      console.log(
        `[cross-season dup] ${comp?.name} — ${teamName.get(a.home_team_id)} vs ${teamName.get(a.away_team_id)}`
      );
      for (const m of [a, b]) {
        const s = seasonById.get(m.season_id);
        const fits = kickoffFitsSeason(m.kickoff_at, s.year);
        if (!fits) wrongSeasonCounts.set(m.season_id, (wrongSeasonCounts.get(m.season_id) ?? 0) + 1);
        console.log(
          `    id=${m.id} SEASON ${s.year} kickoff=${m.kickoff_at} round=${JSON.stringify(m.round)} ` +
          `api_football_id=${m.api_football_id ?? 'null'} bsd_event_id=${m.bsd_event_id ?? 'null'}` +
          (fits ? '' : '  <-- kickoff outside this season!')
        );
      }
    }
  }

  console.log(`\n${clusters} cross-season duplicate pair(s) found.`);
  if (wrongSeasonCounts.size > 0) {
    console.log('\nMisplaced rows per season:');
    for (const [sid, n] of wrongSeasonCounts.entries()) {
      const s = seasonById.get(sid);
      const comp = compById.get(s?.competition_id);
      console.log(`  ${comp?.name} ${s?.year} (season_id=${sid}): ${n} row(s) whose kickoff doesn't fit the season`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
