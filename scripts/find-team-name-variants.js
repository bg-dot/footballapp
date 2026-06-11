// ============================================================
// Print raw team rows matching a few name fragments, to debug
// why dedupe-teams.js isn't grouping certain clubs together.
//
// Usage:
//   node scripts/find-team-name-variants.js
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const FRAGMENTS = ['sunderland', 'bournemouth', 'atletico', 'atlético', 'madrid'];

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
  const teams = await fetchAll('teams', 'id, name, short_name, country, api_football_id, bsd_team_id');
  for (const frag of FRAGMENTS) {
    const matches = teams.filter((t) => t.name?.toLowerCase().includes(frag) || t.short_name?.toLowerCase().includes(frag));
    console.log(`\n--- "${frag}" (${matches.length}) ---`);
    for (const m of matches) {
      console.log(`  id=${m.id} name="${m.name}" short_name="${m.short_name ?? 'null'}" country=${m.country ?? 'null'} api_football_id=${m.api_football_id ?? 'null'} bsd_team_id=${m.bsd_team_id ?? 'null'}`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
