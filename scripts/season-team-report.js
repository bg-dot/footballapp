// ============================================================
// Report league seasons with more teams than a league should
// have — symptom of duplicate team rows (alternate name variants
// inserted by BSD sync) carrying duplicate matches.
//
// For each league season, counts matches per team. Real league
// teams cluster near the max (everyone plays ~2*(n-1) games);
// duplicate/foreign team rows show up with far fewer. Teams with
// fewer than 60% of the season's max games are flagged.
//
// Read-only.
//
// Usage:
//   node scripts/season-team-report.js
//   node scripts/season-team-report.js --season=<season_id>   # one season, full team list
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const seasonFilter = process.argv.find((a) => a.startsWith('--season='))?.split('=')[1];

const CUP_COMPETITIONS = ['UEFA Champions League', 'UEFA Europa League', 'UEFA Conference League', 'FIFA World Cup'];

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

async function main() {
  const teams = await fetchAll('teams', 'id, name, api_football_id, bsd_team_id');
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const seasons = await fetchAll('seasons', 'id, year, competition_id');
  const competitions = await fetchAll('competitions', 'id, name');
  const compById = new Map(competitions.map((c) => [c.id, c]));
  const seasonById = new Map(seasons.map((s) => [s.id, s]));

  const matches = await fetchAll('matches', 'id, season_id, home_team_id, away_team_id');

  const bySeason = new Map();
  for (const m of matches) {
    if (seasonFilter && m.season_id !== seasonFilter) continue;
    if (!bySeason.has(m.season_id)) bySeason.set(m.season_id, new Map());
    const counts = bySeason.get(m.season_id);
    counts.set(m.home_team_id, (counts.get(m.home_team_id) ?? 0) + 1);
    counts.set(m.away_team_id, (counts.get(m.away_team_id) ?? 0) + 1);
  }

  for (const [seasonId, counts] of bySeason.entries()) {
    const season = seasonById.get(seasonId);
    const comp = season ? compById.get(season.competition_id) : null;
    if (!seasonFilter && CUP_COMPETITIONS.includes(comp?.name)) continue;

    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const maxGames = sorted[0]?.[1] ?? 0;
    const threshold = maxGames * 0.6;
    const flagged = sorted.filter(([, n]) => n < threshold);

    if (!seasonFilter && flagged.length === 0) continue;

    const label = `${comp?.name ?? '?'} ${season?.year ?? '?'}`;
    const totalMatches = [...counts.values()].reduce((s, n) => s + n, 0) / 2;
    console.log(`\n=== ${label} (season_id=${seasonId}) — ${counts.size} teams, ${totalMatches} matches, max ${maxGames} games/team ===`);

    // The team with maxGames defines the threshold, so it's never
    // "flagged" itself — but if it's far above the rest, IT is the
    // anomaly (e.g. a still-unmerged duplicate holding extra matches).
    // Always show it for context.
    const list = seasonFilter ? sorted : [sorted[0], ...flagged.filter(([id]) => id !== sorted[0][0])];
    for (const [teamId, n] of list) {
      const t = teamById.get(teamId);
      const mark = n < threshold ? '  [suspect]' : n === maxGames ? '  [max]' : '';
      console.log(
        `  ${String(n).padStart(3)} games — "${t?.name ?? teamId}" (api_football_id=${t?.api_football_id ?? 'null'}, bsd_team_id=${t?.bsd_team_id ?? 'null'})${mark}`
      );
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
