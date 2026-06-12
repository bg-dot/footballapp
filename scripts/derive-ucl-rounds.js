// ============================================================
// Derive rounds for classic-format UCL seasons (2003/04–2023/24)
// where no source has round data (BSD returns no round fields,
// football-data.org's free tier 403s on old seasons).
//
// The classic format is fixed and strictly chronological:
//   96 group matches  — 6 matchdays of 16, each a tight date
//                       cluster separated by weeks
//   16 Round of 16, 8 Quarter-finals, 4 Semi-finals, 1 Final
// So sorting by kickoff and counting yields the TRUE labels —
// no guessing. The script refuses to run unless the season has
// exactly 125 round-less matches (i.e. the whole tournament),
// so it can never mislabel a partially-covered season.
//
// Usage:
//   node scripts/derive-ucl-rounds.js --year=2021           # dry run
//   node scripts/derive-ucl-rounds.js --year=2021 --apply
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const apply = process.argv.includes('--apply');
const year = process.argv.find((a) => a.startsWith('--year='))?.split('=')[1];
if (!year) {
  console.error('Usage: node scripts/derive-ucl-rounds.js --year=YYYY [--apply]');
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
  const { data: comp } = await supabase
    .from('competitions').select('id, name').eq('name', 'UEFA Champions League').single();
  if (!comp) throw new Error('UEFA Champions League competition not found');
  const { data: season } = await supabase
    .from('seasons').select('id').eq('competition_id', comp.id).eq('year', year).single();
  if (!season) throw new Error(`No UCL season row for year ${year}`);

  const matches = await fetchAll(
    'matches',
    'id, kickoff_at, round, home_team_id, away_team_id',
    (q) => q.eq('season_id', season.id)
  );
  const roundless = matches.filter((m) => m.round == null || m.round === '');

  console.log(`UCL ${year}: ${matches.length} matches, ${roundless.length} without round.`);
  if (roundless.length !== 125 || matches.length !== 125) {
    console.error(
      'Refusing: classic-format derivation requires the season to be exactly the 125 ' +
      'main-tournament matches, ALL without rounds. This season does not match — ' +
      'mixing derived labels with sourced ones could mislabel matches.'
    );
    process.exit(1);
  }

  const sorted = [...roundless].sort((a, b) => new Date(a.kickoff_at) - new Date(b.kickoff_at));

  const updates = [];
  // Group stage: 6 matchdays x 16, each matchday a 1-2 day cluster.
  // Sanity-check the clustering: a new matchday must start on a gap > 5 days.
  const group = sorted.slice(0, 96);
  let md = 1;
  for (let i = 0; i < group.length; i++) {
    if (i > 0) {
      const gapDays = (new Date(group[i].kickoff_at) - new Date(group[i - 1].kickoff_at)) / 86400000;
      const boundary = i % 16 === 0;
      if (boundary && gapDays < 5) {
        console.error(`Refusing: expected a >5 day gap before matchday ${md + 1}, got ${gapDays.toFixed(1)} days at index ${i}. Schedule doesn't fit the classic format.`);
        process.exit(1);
      }
      if (!boundary && gapDays > 5) {
        console.error(`Refusing: ${gapDays.toFixed(1)} day gap INSIDE matchday ${md} at index ${i}. Schedule doesn't fit the classic format.`);
        process.exit(1);
      }
      if (boundary) md++;
    }
    updates.push({ id: group[i].id, round: `Group Stage - ${md}` });
  }

  const phases = [
    ['Round of 16', 16],
    ['Quarter-finals', 8],
    ['Semi-finals', 4],
    ['Final', 1],
  ];
  let idx = 96;
  for (const [label, count] of phases) {
    for (const m of sorted.slice(idx, idx + count)) updates.push({ id: m.id, round: label });
    idx += count;
  }

  const summary = new Map();
  for (const u of updates) summary.set(u.round, (summary.get(u.round) ?? 0) + 1);
  console.log('\nLabels to write:');
  for (const [label, n] of summary.entries()) console.log(`  ${String(n).padStart(3)}x ${label}`);

  if (!apply) {
    console.log(`\nDone (dry run). ${updates.length} match(es) would be updated. Re-run with --apply.`);
    return;
  }

  let done = 0;
  for (const u of updates) {
    const { error } = await supabase.from('matches').update({ round: u.round }).eq('id', u.id);
    if (error) { console.log(`  [error] ${u.id}: ${error.message}`); continue; }
    done++;
  }
  console.log(`\nDone. ${done}/${updates.length} match(es) updated.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
