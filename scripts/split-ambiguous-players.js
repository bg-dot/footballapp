// ============================================================
// Split players that merged several real people into one row.
//
// Player identity is the slug of the lineup name, and abbreviated
// names ("J. Martinez") are shared by multiple different players —
// so Inter's goalkeeper, a Mechelen defender and an Alverca player
// all collapsed into one "j-martinez" row, whose BSD profile (market
// value, position, nationality) then got matched against the wrong
// person.
//
// This script re-keys every abbreviated-name player PER TEAM, matching
// the new convention in sync-players.js:
//   - appearances are grouped by team;
//   - the team with the most appearances keeps the original row (slug
//     becomes "j-martinez-inter"), other teams get fresh rows and their
//     appearances are moved over;
//   - aggregate stats are recomputed per row from the regrouped
//     appearances;
//   - on rows that were actually split, the BSD profile fields are
//     cleared — they were matched against a mixed identity and can't
//     be trusted. Re-enrich afterwards with:
//        node scripts/bsd-sync-players.js --mode=match
//     (its team-history matching now sees clean single-team rows).
//
// If a target slug already exists (e.g. sync-players already created
// the per-team row), the group's appearances are moved into it. Rows
// that end up colliding in ways this script won't decide on its own are
// written to split-collisions.json in the {a, b} pair format consumed by
// scripts/merge-players.js.
//
// user_player_ratings stay on the original row — there's no way to tell
// which of the split identities a user meant to rate.
//
// Usage:
//   node scripts/split-ambiguous-players.js            # dry run
//   node scripts/split-ambiguous-players.js --apply    # write changes
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';
import { writeFileSync } from 'fs';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const APPLY = process.argv.includes('--apply');

// Keep in sync with scripts/sync-players.js
const ABBREVIATED_RE = /^\p{L}\.\s/u;

function slugify(name) {
  return name
    .normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// BSD profile fields — cleared on split rows (matched against a mixed
// identity). Same set bsd-sync-players.js::profileUpdate writes.
const ENRICHMENT_CLEAR = {
  bsd_player_id: null, short_name: null, specific_position: null,
  nationality: null, date_of_birth: null, height_cm: null, weight_kg: null,
  preferred_foot: null, market_value_eur: null, contract_until: null,
  availability: null, bsd_rating: null, potential: null, injury_risk: null,
  wage_eur_annual: null, attributes: null, strengths: null, weaknesses: null,
};

async function fetchAll(table, select, filter = (q) => q) {
  const rows = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await filter(supabase.from(table).select(select)).range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows;
}

function statsFromGroup(rows) {
  const s = { appearances: rows.length, goals: 0, own_goals: 0, yellow_cards: 0, red_cards: 0, first_seen_at: null, last_seen_at: null };
  for (const a of rows) {
    s.goals += a.goals ?? 0;
    s.own_goals += a.own_goals ?? 0;
    if (a.yellow_card) s.yellow_cards++;
    if (a.red_card) s.red_cards++;
    const ko = a.match?.kickoff_at ?? null;
    if (ko) {
      if (!s.first_seen_at || ko < s.first_seen_at) s.first_seen_at = ko;
      if (!s.last_seen_at || ko > s.last_seen_at) s.last_seen_at = ko;
    }
  }
  return s;
}

function dominantPosition(rows, fallback) {
  const counts = new Map();
  for (const a of rows) if (a.position) counts.set(a.position, (counts.get(a.position) ?? 0) + 1);
  let best = fallback ?? null, bestCount = 0;
  for (const [pos, count] of counts) if (count > bestCount) { best = pos; bestCount = count; }
  return best;
}

// Moves one appearance group to another player id. Falls back to row-by-row
// when the bulk update hits the (player_id, match_id) unique constraint —
// the target already has that match, so the source row is a duplicate and
// gets deleted instead.
async function moveAppearances(fromId, toId, teamId, rows) {
  const bulk = await supabase
    .from('player_appearances')
    .update({ player_id: toId })
    .eq('player_id', fromId)
    .eq('team_id', teamId);
  if (!bulk.error) return;
  if (!/duplicate|unique/i.test(bulk.error.message)) throw bulk.error;

  for (const a of rows) {
    const one = await supabase
      .from('player_appearances')
      .update({ player_id: toId })
      .eq('player_id', fromId)
      .eq('match_id', a.match_id);
    if (one.error && /duplicate|unique/i.test(one.error.message)) {
      await supabase.from('player_appearances').delete().eq('player_id', fromId).eq('match_id', a.match_id);
    } else if (one.error) {
      throw one.error;
    }
  }
}

async function main() {
  console.log('Loading players…');
  const players = await fetchAll('players', 'id, name, slug, position, appearances');
  const ambiguous = players.filter((p) => p.name && ABBREVIATED_RE.test(p.name.trim()));
  const slugTaken = new Map(players.map((p) => [p.slug, p]));
  console.log(`  → ${players.length} players, ${ambiguous.length} with abbreviated names`);

  console.log('Loading teams…');
  const teams = await fetchAll('teams', 'id, name');
  const teamName = new Map(teams.map((t) => [t.id, t.name]));

  console.log('Loading appearances of abbreviated-name players…');
  const appsByPlayer = new Map();
  const ids = ambiguous.map((p) => p.id);
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const rows = await fetchAll(
      'player_appearances',
      'player_id, team_id, match_id, position, goals, own_goals, yellow_card, red_card, match:matches(kickoff_at)',
      (q) => q.in('player_id', chunk)
    );
    for (const a of rows) {
      let arr = appsByPlayer.get(a.player_id);
      if (!arr) { arr = []; appsByPlayer.set(a.player_id, arr); }
      arr.push(a);
    }
  }

  const collisions = [];
  let renamed = 0, split = 0, created = 0, movedIntoExisting = 0;

  for (const player of ambiguous) {
    const apps = appsByPlayer.get(player.id) ?? [];
    const groups = new Map(); // team_id -> appearance rows
    for (const a of apps) {
      if (!a.team_id) continue;
      let arr = groups.get(a.team_id);
      if (!arr) { arr = []; groups.set(a.team_id, arr); }
      arr.push(a);
    }
    if (groups.size === 0) continue;

    const baseSlug = slugify(player.name);
    const compositeFor = (teamId) => {
      const ts = slugify(teamName.get(teamId) ?? '');
      return ts ? `${baseSlug}-${ts}` : null;
    };

    // ── Single team: only the slug needs the team suffix ──
    if (groups.size === 1) {
      const [teamId] = groups.keys();
      const newSlug = compositeFor(teamId);
      if (!newSlug || newSlug === player.slug) continue;
      const taken = slugTaken.get(newSlug);
      if (taken && taken.id !== player.id) {
        collisions.push({ a: taken, b: player, shared_teams: [teamName.get(teamId)], reason: 'rename target exists' });
        continue;
      }
      console.log(`[rename] "${player.name}"  ${player.slug} → ${newSlug}  (${teamName.get(teamId)})`);
      renamed++;
      if (!APPLY) continue;
      const { error } = await supabase.from('players')
        .update({ slug: newSlug, current_team_id: teamId })
        .eq('id', player.id);
      if (error) console.log(`  [error] ${error.message}`);
      else slugTaken.set(newSlug, player);
      continue;
    }

    // ── Multi team: split ──
    const sorted = [...groups.entries()].sort((x, y) => y[1].length - x[1].length);
    const [dominantTeamId, dominantRows] = sorted[0];
    split++;
    console.log(`[split] "${player.name}" (${player.slug}) plays for ${groups.size} teams:`);
    for (const [teamId, rows] of sorted) {
      console.log(`    ${teamName.get(teamId) ?? teamId}: ${rows.length} appearance(s)${teamId === dominantTeamId ? '  ← keeps the row' : ''}`);
    }
    if (!APPLY) continue;

    for (const [teamId, rows] of sorted) {
      const newSlug = compositeFor(teamId);
      if (!newSlug) continue;
      const stats = statsFromGroup(rows);
      const existing = slugTaken.get(newSlug);

      if (existing && existing.id !== player.id) {
        // sync-players already created the per-team row — fold into it
        await moveAppearances(player.id, existing.id, teamId, rows);
        await supabase.from('players').update({ ...stats, updated_at: new Date().toISOString() }).eq('id', existing.id);
        movedIntoExisting++;
        console.log(`    [moved] ${rows.length} appearance(s) → existing "${newSlug}"`);
      } else if (teamId === dominantTeamId) {
        const { error } = await supabase.from('players').update({
          slug: newSlug,
          current_team_id: teamId,
          position: dominantPosition(rows, player.position),
          ...stats,
          ...ENRICHMENT_CLEAR,
          updated_at: new Date().toISOString(),
        }).eq('id', player.id);
        if (error) console.log(`    [error] keeping row: ${error.message}`);
        else slugTaken.set(newSlug, player);
      } else {
        const { data: createdRow, error } = await supabase.from('players').insert({
          name: player.name,
          slug: newSlug,
          position: dominantPosition(rows, null),
          current_team_id: teamId,
          ...stats,
        }).select('id, slug').single();
        if (error) {
          console.log(`    [error] creating "${newSlug}": ${error.message}`);
          continue;
        }
        slugTaken.set(newSlug, { id: createdRow.id, name: player.name, slug: newSlug });
        await moveAppearances(player.id, createdRow.id, teamId, rows);
        created++;
        console.log(`    [created] "${newSlug}" with ${rows.length} appearance(s)`);
      }
    }
  }

  if (collisions.length > 0) {
    writeFileSync('split-collisions.json', JSON.stringify(collisions, null, 2));
    console.log(`\n${collisions.length} collision(s) written to split-collisions.json`);
    console.log('Review and merge with: node scripts/merge-players.js --pairs=split-collisions.json');
  }

  console.log(
    `\nDone${APPLY ? '' : ' (dry run)'}. ${renamed} renamed, ${split} split ` +
    `(${created} new rows, ${movedIntoExisting} groups folded into existing rows).`
  );
  if (APPLY && split > 0) {
    console.log('\nSplit rows had their BSD profile cleared. Re-enrich with:');
    console.log('  node scripts/bsd-sync-players.js --mode=match');
  }
  if (!APPLY) console.log('Re-run with --apply to write the changes.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
