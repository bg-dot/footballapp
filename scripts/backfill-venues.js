// ============================================================
// Backfill missing match venues
//
// matches.venue only ever came from API-Football. Matches imported purely
// from BSD (new leagues, or older seasons BSD covers but API-Football
// doesn't) have venue = null. Most teams play almost all home games at the
// same stadium, so:
//
//   1. --mode=fill-from-history (default)
//      For each team, find its most common venue from matches that DO have
//      one, then fill that venue into the team's other home matches that
//      are missing it. No manual work — covers the vast majority of cases.
//
//   2. --mode=report-missing
//      After step 1, some teams have NO venue on file anywhere (entire
//      leagues imported only via BSD). Writes scripts/venue-overrides.json
//      listing those teams (with how many matches are affected) so you can
//      fill in `"venue"` by hand — once per team, not once per match.
//
//   3. --mode=apply-overrides
//      Reads scripts/venue-overrides.json and applies each team's `"venue"`
//      to all of that team's home matches still missing one.
//
// Usage:
//   node scripts/backfill-venues.js --mode=fill-from-history
//   node scripts/backfill-venues.js --mode=report-missing
//   ... fill in venues in scripts/venue-overrides.json ...
//   node scripts/backfill-venues.js --mode=apply-overrides
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const args = process.argv.slice(2);
const modeArg = args.find((a) => a.startsWith('--mode='));
const mode = modeArg ? modeArg.split('=')[1] : 'fill-from-history';

const OVERRIDES_PATH = new URL('./venue-overrides.json', import.meta.url);

async function fetchAll(table, select, filters = (q) => q) {
  const rows = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await filters(supabase.from(table).select(select)).range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows;
}

// Seasons played at neutral venues — the "home team's usual stadium"
// heuristic is wrong there (it stamped World Cup matches with club /
// national stadiums on the wrong continent).
async function neutralVenueSeasonIds() {
  const { data: comps } = await supabase
    .from('competitions')
    .select('id')
    .eq('slug', 'world-cup');
  const compIds = (comps ?? []).map((c) => c.id);
  if (compIds.length === 0) return new Set();
  const { data: seasons } = await supabase
    .from('seasons')
    .select('id')
    .in('competition_id', compIds);
  return new Set((seasons ?? []).map((s) => s.id));
}

async function fillFromHistory() {
  console.log('Loading matches...');
  const allMatches = await fetchAll('matches', 'id, home_team_id, venue, season_id');
  const neutralSeasons = await neutralVenueSeasonIds();
  const matches = allMatches.filter((m) => !neutralSeasons.has(m.season_id));
  console.log(`(${allMatches.length - matches.length} neutral-venue tournament matches excluded)`);

  const venueCounts = new Map(); // team_id -> Map<venue, count>
  for (const m of matches) {
    if (!m.venue) continue;
    if (!venueCounts.has(m.home_team_id)) venueCounts.set(m.home_team_id, new Map());
    const counts = venueCounts.get(m.home_team_id);
    counts.set(m.venue, (counts.get(m.venue) ?? 0) + 1);
  }

  const teamVenue = new Map(); // team_id -> most common venue
  for (const [teamId, counts] of venueCounts) {
    let best = null;
    let bestCount = 0;
    for (const [venue, count] of counts) {
      if (count > bestCount) {
        best = venue;
        bestCount = count;
      }
    }
    teamVenue.set(teamId, best);
  }

  const toFill = matches.filter((m) => !m.venue && teamVenue.has(m.home_team_id));
  console.log(`${toFill.length} matches can be filled from their home team's existing venue history.`);

  let updated = 0;
  for (const m of toFill) {
    const venue = teamVenue.get(m.home_team_id);
    const { error } = await supabase.from('matches').update({ venue }).eq('id', m.id);
    if (error) {
      console.log(`  [error] ${m.id}: ${error.message}`);
      continue;
    }
    updated++;
  }
  console.log(`Done. ${updated} matches updated.`);
  console.log(`Run --mode=report-missing to see which teams still have no venue at all.`);
}

async function reportMissing() {
  console.log('Loading matches and teams...');
  const matches = await fetchAll('matches', 'id, home_team_id, venue');
  const teams = await fetchAll('teams', 'id, name, country');
  const teamById = new Map(teams.map((t) => [t.id, t]));

  const hasVenue = new Set();
  const missingCounts = new Map(); // team_id -> count
  for (const m of matches) {
    if (m.venue) {
      hasVenue.add(m.home_team_id);
    } else {
      missingCounts.set(m.home_team_id, (missingCounts.get(m.home_team_id) ?? 0) + 1);
    }
  }

  const teamsNeedingOverride = [...missingCounts.entries()]
    .filter(([teamId]) => !hasVenue.has(teamId))
    .map(([teamId, count]) => {
      const team = teamById.get(teamId);
      return {
        team_id: teamId,
        team_name: team?.name ?? '(unknown)',
        country: team?.country ?? null,
        missing_matches: count,
        venue: null,
      };
    })
    .sort((a, b) => b.missing_matches - a.missing_matches);

  fs.writeFileSync(OVERRIDES_PATH, JSON.stringify(teamsNeedingOverride, null, 2));
  console.log(`${teamsNeedingOverride.length} teams have no venue on file at all (${teamsNeedingOverride.reduce((s, t) => s + t.missing_matches, 0)} matches).`);
  console.log(`Written to ${OVERRIDES_PATH.pathname} — fill in the "venue" field for each team, then run --mode=apply-overrides.`);
}

async function applyOverrides() {
  if (!fs.existsSync(OVERRIDES_PATH)) {
    throw new Error(`${OVERRIDES_PATH.pathname} not found — run --mode=report-missing first.`);
  }
  const overrides = JSON.parse(fs.readFileSync(OVERRIDES_PATH, 'utf-8'));
  let updated = 0;
  for (const { team_id, team_name, venue, missing_matches } of overrides) {
    if (!venue) continue;
    const { error, count } = await supabase
      .from('matches')
      .update({ venue }, { count: 'exact' })
      .eq('home_team_id', team_id)
      .is('venue', null);
    if (error) {
      console.log(`  [error] ${team_name}: ${error.message}`);
      continue;
    }
    console.log(`  [ok] ${team_name} (${missing_matches} matches) -> "${venue}" — ${count} updated`);
    updated += count ?? 0;
  }
  console.log(`Done. ${updated} matches updated.`);
}

async function main() {
  if (mode === 'fill-from-history') await fillFromHistory();
  else if (mode === 'report-missing') await reportMissing();
  else if (mode === 'apply-overrides') await applyOverrides();
  else throw new Error(`Unknown --mode=${mode}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
