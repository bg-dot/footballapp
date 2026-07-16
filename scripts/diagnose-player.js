// ============================================================
// Player data diagnostic (read-only — zero writes).
//
// Prints everything the DB knows about players matching a name:
//   - every matching `players` row (slug, stored team, stored aggregates)
//   - the team derived from the latest appearance (what the detail page
//     shows) vs the stored current_team_id (what the /players list shows)
//     → a mismatch means scripts/repair-player-teams.sql is needed
//   - appearance counts per team and per season
//     → totals split across several rows mean duplicates; run
//       find-duplicate-players.js + merge-players.js
//     → a single row with fewer apps than reality means missing lineup
//       coverage in bsd_match_data for those seasons, not a bug here
//
// Usage:
//   node scripts/diagnose-player.js mbappe
//   node scripts/diagnose-player.js "donnarumma"
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const query = process.argv[2];
if (!query) {
  console.error('Usage: node scripts/diagnose-player.js <name-or-slug-fragment>');
  process.exit(1);
}

async function main() {
  const { data: players, error } = await supabase
    .from('players')
    .select(`
      id, name, slug, appearances, goals, bsd_player_id, market_value_eur, bsd_rating,
      current_team:teams(id, name)
    `)
    .or(`name.ilike.%${query}%,slug.ilike.%${query}%`)
    .order('appearances', { ascending: false })
    .limit(20);
  if (error) throw error;

  if (!players || players.length === 0) {
    console.log(`No players matching "${query}"`);
    return;
  }

  console.log(`${players.length} player row(s) matching "${query}":\n`);

  for (const p of players) {
    console.log(`━━ ${p.name}  (slug: ${p.slug})`);
    console.log(`   stored: ${p.appearances ?? 0} apps · ${p.goals ?? 0} goals · team: ${p.current_team?.name ?? '—'} · bsd_id: ${p.bsd_player_id ?? '—'} · rating: ${p.bsd_rating ?? '—'}`);

    const { data: apps } = await supabase
      .from('player_appearances')
      .select('team:teams(name), match:matches(kickoff_at, status)')
      .eq('player_id', p.id)
      .order('match(kickoff_at)', { ascending: false })
      .limit(1000);

    const rows = (apps ?? []).filter(a => a.match?.kickoff_at);
    if (rows.length === 0) {
      console.log('   appearances in DB: none\n');
      continue;
    }

    const latest = rows[0];
    const stored = p.current_team?.name ?? null;
    const derived = latest.team?.name ?? null;
    const flag = stored !== derived ? '  ⚠️  STALE — run scripts/repair-player-teams.sql' : '  ✓ consistent';
    console.log(`   latest appearance team: ${derived ?? '—'} (${latest.match.kickoff_at.slice(0, 10)}) vs stored: ${stored ?? '—'}${flag}`);

    const byTeam = new Map();
    const bySeason = new Map();
    for (const a of rows) {
      const t = a.team?.name ?? '?';
      byTeam.set(t, (byTeam.get(t) ?? 0) + 1);
      const d = new Date(a.match.kickoff_at);
      // European season label: Jul-Jun
      const start = d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
      const season = `${start}-${String(start + 1).slice(2)}`;
      bySeason.set(season, (bySeason.get(season) ?? 0) + 1);
    }
    console.log(`   by team:   ${[...byTeam.entries()].map(([t, n]) => `${t}: ${n}`).join(' · ')}`);
    console.log(`   by season: ${[...bySeason.entries()].sort().map(([s, n]) => `${s}: ${n}`).join(' · ')}\n`);
  }

  if (players.length > 1) {
    console.log('Multiple rows matched. If two rows are the same real person');
    console.log('(e.g. "K. Mbappé" + "Kylian Mbappé"), their appearances are split —');
    console.log('run: node scripts/find-duplicate-players.js');
    console.log('then: node scripts/merge-players.js --pairs=duplicate-players.json --apply');
  }
}

main().catch(err => { console.error(err); process.exit(1); });
