// ============================================================
// Dedupe teams — fixes duplicate team rows created by bsd-sync.js
//
// Root cause: bsd-sync.js's resolveTeam() loaded `teams` with a plain
// `.select(...)` (no pagination). Once the `teams` table grew past
// PostgREST's default 1000-row limit, resolveTeam stopped seeing teams
// past row 1000, decided they "didn't exist", and INSERTed brand new rows
// for them (e.g. a second "Real Madrid CF" alongside the original "Real
// Madrid"). Every match BSD synced for those clubs then got attached to
// the new duplicate team — which is also why dedupe-matches.js couldn't
// find them (it only matches on identical home/away team ids).
//
// This script:
//   1. Groups teams by normalized name (same normalizeTeamName as
//      bsd-sync.js).
//   2. For each group with >1 row, picks a primary (prefers the one with
//      api_football_id set — the original API-Football row) and merges
//      the rest into it: repoints matches.home_team_id/away_team_id,
//      users.favorite_team_id, standings.team_id (de-duplicating on
//      season_id), copies over bsd_team_id/country/logo_url if the
//      primary is missing them, then deletes the duplicate row.
//   3. Afterwards, re-run dedupe-matches.js --apply — merging teams will
//      surface fixture-level duplicates (same home/away team on both
//      sides) that dedupe-matches.js can now match and merge.
//
// Usage:
//   node scripts/dedupe-teams.js              # dry run, just reports
//   node scripts/dedupe-teams.js --apply      # actually merge + delete
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const apply = process.argv.includes('--apply');

function normalizeTeamName(name) {
  return name
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // strip accents
    .replace(/\b(fc|fk|sk|ac|cf|sc|jk|afc|club|de|caykur|spor kulübü)\b/g, '')
    .replace(/spor\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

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
  console.log('Fetching all teams...');
  const teams = await fetchAll('teams', 'id, name, short_name, country, logo_url, api_football_id, bsd_team_id');
  console.log(`${teams.length} teams total.`);

  const groups = new Map();
  for (const t of teams) {
    const key = normalizeTeamName(t.name);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }

  let groupsWithDupes = 0;
  let merged = 0;

  for (const rows of groups.values()) {
    if (rows.length < 2) continue;
    groupsWithDupes++;

    // Prefer the row with api_football_id (the original API-Football team);
    // otherwise the one with the most fields filled in.
    const primary =
      rows.find((t) => t.api_football_id != null) ??
      [...rows].sort((a, b) => Object.values(b).filter((v) => v != null).length - Object.values(a).filter((v) => v != null).length)[0];
    const dupes = rows.filter((t) => t.id !== primary.id);

    console.log(`\n[group] "${primary.name}" (${primary.id}) <- ${dupes.map((d) => `"${d.name}" (${d.id})`).join(', ')}`);

    if (!apply) continue;

    // Track which fields primary still needs (filled in after each dupe is
    // deleted, since e.g. bsd_team_id is UNIQUE and would collide while the
    // dupe row still holds that value).
    const needs = ['country', 'logo_url', 'short_name', 'bsd_team_id'].filter((f) => primary[f] == null);

    for (const dupe of dupes) {
      // Repoint matches
      await supabase.from('matches').update({ home_team_id: primary.id }).eq('home_team_id', dupe.id);
      await supabase.from('matches').update({ away_team_id: primary.id }).eq('away_team_id', dupe.id);

      // Repoint users' favorite team
      await supabase.from('users').update({ favorite_team_id: primary.id }).eq('favorite_team_id', dupe.id);

      // Repoint standings, avoiding (season_id, team_id) collisions
      const { data: dupeStandings } = await supabase
        .from('standings')
        .select('id, season_id')
        .eq('team_id', dupe.id);
      for (const s of dupeStandings ?? []) {
        const { data: existing } = await supabase
          .from('standings')
          .select('id')
          .eq('season_id', s.season_id)
          .eq('team_id', primary.id)
          .maybeSingle();
        if (existing) {
          await supabase.from('standings').delete().eq('id', s.id);
        } else {
          await supabase.from('standings').update({ team_id: primary.id }).eq('id', s.id);
        }
      }

      const { error: delErr } = await supabase.from('teams').delete().eq('id', dupe.id);
      if (delErr) {
        console.log(`  [error] failed to delete duplicate team ${dupe.id}: ${delErr.message}`);
        continue;
      }

      // Now that the dupe is gone, fill any still-missing primary fields
      // from it (e.g. bsd_team_id, which is UNIQUE).
      const fill = {};
      for (let i = needs.length - 1; i >= 0; i--) {
        const field = needs[i];
        if (dupe[field] != null) {
          fill[field] = dupe[field];
          needs.splice(i, 1);
        }
      }
      if (Object.keys(fill).length > 0) {
        const { error } = await supabase.from('teams').update(fill).eq('id', primary.id);
        if (error) console.log(`  [error] failed to fill primary fields from "${dupe.name}": ${error.message}`);
        else Object.assign(primary, fill);
      }

      console.log(`  [merged] "${dupe.name}" (${dupe.id}) -> ${primary.id}`);
      merged++;
    }
  }

  console.log(`\nDone. ${groupsWithDupes} name groups had duplicates, ${merged} duplicate teams merged${apply ? '' : ' (dry run)'}.`);
  if (!apply && groupsWithDupes > 0) {
    console.log('Re-run with --apply to perform the merge.');
  }
  if (apply && merged > 0) {
    console.log('Now run: node scripts/dedupe-matches.js --apply (merging teams may have created new fixture-level duplicates).');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
