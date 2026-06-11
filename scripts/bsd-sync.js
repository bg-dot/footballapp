// ============================================================
// BSD (sports.bzzoiro.com) — Faz 1 sync
//
// Usage:
//   node scripts/bsd-sync.js --mode=inspect
//     Dumps Süper Lig seasons in our DB + match counts per season.
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const SUPER_LIG_COMPETITION_ID = 'eb055469-62df-4be0-b6b4-e31195c54d4e';

async function inspect() {
  const { data: seasons, error } = await supabase
    .from('seasons')
    .select('id, year, current')
    .eq('competition_id', SUPER_LIG_COMPETITION_ID)
    .order('year', { ascending: false });

  if (error) throw error;

  console.log(`[seasons] ${seasons.length} row(s) for Süper Lig:`);
  for (const s of seasons) {
    const { count } = await supabase
      .from('matches')
      .select('id', { count: 'exact', head: true })
      .eq('season_id', s.id);
    console.log(`  id=${s.id} year=${s.year} current=${s.current} matches=${count}`);
  }

  const { data: sampleMatch } = await supabase
    .from('matches')
    .select('*')
    .eq('season_id', seasons[0].id)
    .limit(1)
    .maybeSingle();
  console.log('\n[matches] sample row columns:', sampleMatch ? Object.keys(sampleMatch) : 'none found');
  console.log('[matches] sample row:', sampleMatch);

  const { data: sampleTeam } = await supabase.from('teams').select('*').limit(1).maybeSingle();
  console.log('\n[teams] sample row columns:', sampleTeam ? Object.keys(sampleTeam) : 'none found');
}

const mode = process.argv.find((a) => a.startsWith('--mode='))?.split('=')[1] ?? 'inspect';

if (mode === 'inspect') {
  await inspect();
} else {
  console.error(`Unknown mode: ${mode}. Use --mode=inspect`);
  process.exit(1);
}
