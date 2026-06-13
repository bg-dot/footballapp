// ============================================================
// Clear wrong World Cup venues.
//
// backfill-venues.js --mode=fill-from-history stamped World Cup
// matches with each home team's most common (club/national) stadium —
// wrong, the tournament is played at neutral venues. BSD's World Cup
// API doesn't carry stadium data either, so the venues stay empty:
// the match page simply hides the venue line when it's null, which
// beats showing a stadium on the wrong continent.
//
// Touches ONLY matches in World Cup seasons; general venue logic and
// every other competition are untouched.
//
// Usage:
//   node scripts/clear-worldcup-venues.js          # dry run, reports counts
//   node scripts/clear-worldcup-venues.js --apply  # clear the venues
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
    console.log('  → cleared');
  }

  if (!apply) console.log('\nDry run. Re-run with --apply to clear.');
  else console.log('\nDone.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
