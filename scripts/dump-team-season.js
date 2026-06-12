// ============================================================
// Dump every match for one team in one season — diagnostic for
// the doubled-season teams (Rennes 66 games etc.). Shows kickoff,
// opponent, round and source ids so the two interleaved schedules
// can be told apart.
//
// Read-only.
//
// Usage:
//   node scripts/dump-team-season.js --season=<season_id> --team=<name substring>
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const seasonId = process.argv.find((a) => a.startsWith('--season='))?.split('=')[1];
const teamQuery = process.argv.find((a) => a.startsWith('--team='))?.split('=')[1];
if (!seasonId || !teamQuery) {
  console.error('Usage: node scripts/dump-team-season.js --season=<season_id> --team=<name substring>');
  process.exit(1);
}

async function fetchAll(table, select, filter) {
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

async function main() {
  const teams = await fetchAll('teams', 'id, name, api_football_id, bsd_team_id');
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const target = teams.filter((t) => t.name.toLowerCase().includes(teamQuery.toLowerCase()));
  if (target.length === 0) {
    console.error(`No team name contains "${teamQuery}".`);
    process.exit(1);
  }
  for (const t of target) {
    console.log(`team: "${t.name}" id=${t.id} api_football_id=${t.api_football_id ?? 'null'} bsd_team_id=${t.bsd_team_id ?? 'null'}`);
  }
  const ids = new Set(target.map((t) => t.id));

  const matches = await fetchAll(
    'matches',
    'id, home_team_id, away_team_id, kickoff_at, status, round, home_score, away_score, api_football_id, bsd_event_id',
    (q) => q.eq('season_id', seasonId)
  );

  const mine = matches
    .filter((m) => ids.has(m.home_team_id) || ids.has(m.away_team_id))
    .sort((a, b) => new Date(a.kickoff_at) - new Date(b.kickoff_at));

  console.log(`\n${mine.length} matches in season ${seasonId}:\n`);
  for (const m of mine) {
    const home = teamById.get(m.home_team_id)?.name ?? m.home_team_id;
    const away = teamById.get(m.away_team_id)?.name ?? m.away_team_id;
    const score = m.home_score != null ? `${m.home_score}-${m.away_score}` : '-';
    console.log(
      `${m.kickoff_at}  ${home} vs ${away}  ${score}  round=${JSON.stringify(m.round)} ` +
      `api_football_id=${m.api_football_id ?? 'null'} bsd_event_id=${m.bsd_event_id ?? 'null'} id=${m.id}`
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
