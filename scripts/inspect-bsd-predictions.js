// ============================================================
// Inspect bsd_match_data.prediction payloads — shows the JSON
// shape and how many matches have prediction data, so the AI
// training script can extract market probabilities as features.
//
// Read-only.
//
// Usage:
//   node scripts/inspect-bsd-predictions.js          # 3 samples + coverage
//   node scripts/inspect-bsd-predictions.js --n=10
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const n = Number(process.argv.find((a) => a.startsWith('--n='))?.split('=')[1] ?? 3);

async function main() {
  const { count: total } = await supabase
    .from('bsd_match_data').select('match_id', { count: 'exact', head: true });
  // bsd-sync.js stores fetch failures as {"error": "..."} — only rows
  // WITHOUT an error key carry real prediction data.
  const { count: real } = await supabase
    .from('bsd_match_data').select('match_id', { count: 'exact', head: true })
    .not('prediction', 'is', null)
    .is('prediction->>error', null);
  console.log(`bsd_match_data: ${total} rows, ${real} with REAL prediction data (rest are nulls/fetch errors)\n`);

  const { data, error } = await supabase
    .from('bsd_match_data')
    .select('match_id, prediction')
    .not('prediction', 'is', null)
    .is('prediction->>error', null)
    .limit(n);
  if (error) throw error;

  for (const row of data ?? []) {
    console.log(`=== match_id=${row.match_id} ===`);
    console.log(JSON.stringify(row.prediction, null, 2).slice(0, 3000));
    console.log();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
