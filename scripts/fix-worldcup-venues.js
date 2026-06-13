// ============================================================
// Fix wrong World Cup venues.
//
// backfill-venues.js --mode=fill-from-history stamped World Cup
// matches with each home team's most common venue — i.e. club or
// national stadiums on the wrong continent. The World Cup is played
// at neutral venues, so those values are garbage.
//
// This script clears venue on every match in the World Cup seasons.
// Afterwards, re-run the football-data sync to repopulate them with
// the real tournament stadiums (fd's match payload carries `venue`
// and sync-fd.js now stores it):
//
//   node scripts/fix-worldcup-venues.js --apply
//   node scripts/sync-fd.js --competition=world-cup
//
// Usage:
//   node scripts/fix-worldcup-venues.js          # dry run, reports counts
//   node scripts/fix-worldcup-venues.js --apply  # clear the venues
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const apply = process.argv.includes('--apply');

async function main() {
  const { data: comp, error: compErr } = await supabase
    .from('competitions').select('id').eq('slug', 'world-cup').single();
  if (compErr || !comp) throw new Error('world-cup competition not found');

  const { data: seasons } = await supabase
    .from('seasons').select('id, year').eq('competition_id', comp.id);
  if (!seasons || seasons.length === 0) throw new Error('no world-cup seasons found');

  for (const season of seasons) {
    const { count } = await supabase
      .from('matches')
      .select('id', { count: 'exact', head: true })
      .eq('season_id', season.id)
      .not('venue', 'is', null);
    console.log(`Season ${season.year}: ${count ?? 0} matches with a venue set`);

    if (!apply || !count) continue;

    const { error } = await supabase
      .from('matches')
      .update({ venue: null })
      .eq('season_id', season.id)
      .not('venue', 'is', null);
    if (error) throw error;
    console.log(`  → cleared`);
  }

  if (!apply) {
    console.log('\nDry run. Re-run with --apply to clear, then run:');
  } else {
    console.log('\nDone. Now repopulate the correct stadiums with:');
  }
  console.log('  node scripts/sync-fd.js --competition=world-cup');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
