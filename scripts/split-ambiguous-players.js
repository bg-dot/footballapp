// ============================================================
// Split/regroup players that share an abbreviated lineup name.
//
// Player identity is the slug of the lineup name, and abbreviated
// names ("J. Martinez") are shared by multiple different players —
// so Inter's goalkeeper, a Mechelen defender and an Alverca player
// all collapsed into one "j-martinez" row, whose BSD profile (market
// value, position, nationality) then got matched against the wrong
// person.
//
// Simply splitting per team is wrong too: transfers would split one
// real player into two rows ("A. Lookman" at Atalanta then Atlético).
// The same person cannot play for two clubs in the same period, so
// club stints whose date ranges DON'T overlap are chained into one
// identity (a transfer), while overlapping stints are different
// people. National-team appearances overlap club football by nature
// (World Cup in the middle of a player's club career), so national
// teams — detected as teams appearing in World Cup seasons — always
// get their own per-team row and never conflict with club identities.
//
// The script is idempotent and works across ALL rows sharing the same
// abbreviated name, so it both splits mixed rows and re-merges rows a
// previous run split too eagerly:
//   1. collect every appearance of every row with the same name;
//   2. group by team, separate national teams, time-cluster the club
//      stints (5-day tolerance);
//   3. each cluster keeps the existing row that already holds most of
//      its appearances (slug becomes "<name>-<dominant team>"),
//      other appearances are moved in; emptied rows are deleted with
//      their user_player_ratings repointed;
//   4. aggregate stats are recomputed; rows whose appearance set
//      changed get their BSD profile cleared — it was matched against
//      a mixed identity. Re-enrich afterwards with:
//         node scripts/bsd-sync-players.js --mode=match
//
// Usage:
//   node scripts/split-ambiguous-players.js            # dry run
//   node scripts/split-ambiguous-players.js --apply    # write changes
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const APPLY = process.argv.includes('--apply');

// Keep in sync with scripts/sync-players.js
const ABBREVIATED_RE = /^\p{L}\.\s/u;

// Two club stints within this many days of each other still count as
// non-overlapping (paperwork around a transfer window).
const OVERLAP_TOLERANCE_MS = 5 * 24 * 60 * 60 * 1000;

function slugify(name) {
  return name
    .normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// BSD profile fields — cleared on rows whose appearance set changed
// (the profile was matched against a mixed identity). Same set
// bsd-sync-players.js::profileUpdate writes.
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

// Teams that play in World Cup seasons are national teams.
async function loadNationalTeamIds() {
  const { data: comp } = await supabase
    .from('competitions').select('id').eq('slug', 'world-cup').maybeSingle();
  if (!comp) return new Set();
  const { data: seasons } = await supabase
    .from('seasons').select('id').eq('competition_id', comp.id);
  const ids = new Set();
  for (const s of seasons ?? []) {
    const matches = await fetchAll('matches', 'home_team_id, away_team_id', (q) => q.eq('season_id', s.id));
    for (const m of matches) {
      if (m.home_team_id) ids.add(m.home_team_id);
      if (m.away_team_id) ids.add(m.away_team_id);
    }
  }
  return ids;
}

function statsFromRows(rows) {
  const s = { appearances: rows.length, goals: 0, own_goals: 0, yellow_cards: 0, red_cards: 0, first_seen_at: null, last_seen_at: null };
  for (const a of rows) {
    s.goals += a.goals ?? 0;
    s.own_goals += a.own_goals ?? 0;
    if (a.yellow_card) s.yellow_cards++;
    if (a.red_card) s.red_cards++;
    const ko = a.kickoff;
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

// Chain club stints whose ranges don't overlap (transfers) into one
// identity; overlapping stints are different people.
function clusterStints(stints) {
  const sorted = [...stints].sort((a, b) => a.start - b.start);
  const clusters = []; // { stints: [], end: number }
  for (const stint of sorted) {
    let best = null;
    for (const c of clusters) {
      if (stint.start >= c.end - OVERLAP_TOLERANCE_MS && (!best || c.end > best.end)) best = c;
    }
    if (best) {
      best.stints.push(stint);
      best.end = Math.max(best.end, stint.end);
    } else {
      clusters.push({ stints: [stint], end: stint.end });
    }
  }
  return clusters.map((c) => c.stints);
}

async function moveAppearanceRow(appearanceRow, toId) {
  const res = await supabase
    .from('player_appearances')
    .update({ player_id: toId })
    .eq('player_id', appearanceRow.player_id)
    .eq('match_id', appearanceRow.match_id);
  if (res.error && /duplicate|unique/i.test(res.error.message)) {
    // target already has this match — the source row is a duplicate
    await supabase.from('player_appearances').delete()
      .eq('player_id', appearanceRow.player_id).eq('match_id', appearanceRow.match_id);
  } else if (res.error) {
    throw res.error;
  }
}

async function repointRatings(fromId, toId) {
  const { data: ratings } = await supabase
    .from('user_player_ratings').select('user_id').eq('player_id', fromId);
  for (const r of ratings ?? []) {
    const res = await supabase
      .from('user_player_ratings')
      .update({ player_id: toId })
      .eq('player_id', fromId)
      .eq('user_id', r.user_id);
    if (res.error && /duplicate|unique/i.test(res.error.message)) {
      await supabase.from('user_player_ratings').delete()
        .eq('player_id', fromId).eq('user_id', r.user_id);
    } else if (res.error) {
      throw res.error;
    }
  }
}

async function main() {
  console.log('Loading players…');
  const players = await fetchAll('players', 'id, name, slug, position');
  const ambiguous = players.filter((p) => p.name && ABBREVIATED_RE.test(p.name.trim()));
  const slugTaken = new Set(players.map((p) => p.slug));
  console.log(`  → ${players.length} players, ${ambiguous.length} with abbreviated names`);

  console.log('Loading teams…');
  const teams = await fetchAll('teams', 'id, name');
  const teamName = new Map(teams.map((t) => [t.id, t.name]));

  console.log('Identifying national teams (World Cup participants)…');
  const nationalTeamIds = await loadNationalTeamIds();
  console.log(`  → ${nationalTeamIds.size} national teams`);

  // Group ambiguous rows by identical (accent-folded) name — all rows that
  // could be the same person or share the same abbreviated name.
  const byName = new Map();
  for (const p of ambiguous) {
    const key = slugify(p.name);
    if (!key) continue;
    let arr = byName.get(key);
    if (!arr) { arr = []; byName.set(key, arr); }
    arr.push(p);
  }

  console.log('Loading appearances…');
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
      a.kickoff = a.match?.kickoff_at ?? null;
      let arr = appsByPlayer.get(a.player_id);
      if (!arr) { arr = []; appsByPlayer.set(a.player_id, arr); }
      arr.push(a);
    }
  }

  let identitiesChanged = 0, rowsCreated = 0, rowsDeleted = 0, renamed = 0;

  for (const [baseSlug, rows] of byName) {
    // All appearances for this name, across every row that carries it
    const allApps = rows.flatMap((p) => appsByPlayer.get(p.id) ?? []);
    if (allApps.length === 0) continue;

    // Group by team
    const byTeam = new Map();
    for (const a of allApps) {
      if (!a.team_id || !a.kickoff) continue;
      let arr = byTeam.get(a.team_id);
      if (!arr) { arr = []; byTeam.set(a.team_id, arr); }
      arr.push(a);
    }
    if (byTeam.size === 0) continue;

    // National teams: always their own identity. Club stints: time-cluster.
    const clubStints = [];
    const identities = []; // { teamIds: [], apps: [] }
    for (const [teamId, apps] of byTeam) {
      if (nationalTeamIds.has(teamId)) {
        identities.push({ teamIds: [teamId], apps });
      } else {
        const times = apps.map((a) => new Date(a.kickoff).getTime());
        clubStints.push({ teamId, apps, start: Math.min(...times), end: Math.max(...times) });
      }
    }
    for (const cluster of clusterStints(clubStints)) {
      identities.push({
        teamIds: cluster.map((s) => s.teamId),
        apps: cluster.flatMap((s) => s.apps),
      });
    }

    // Slug per identity. A single identity (one real player, transfers
    // included) keeps the clean base slug "a-lookman"; only genuinely
    // distinct people sharing the name get a "-<dominant team>" suffix to
    // tell them apart. Latest appearance sets the current (post-transfer) team.
    for (const identity of identities) {
      const counts = new Map();
      for (const a of identity.apps) counts.set(a.team_id, (counts.get(a.team_id) ?? 0) + 1);
      identity.dominantTeamId = [...counts.entries()].sort((x, y) => y[1] - x[1])[0][0];
      identity.slug = identities.length === 1
        ? baseSlug
        : `${baseSlug}-${slugify(teamName.get(identity.dominantTeamId) ?? '')}`;
      const latest = [...identity.apps].sort((x, y) => new Date(y.kickoff) - new Date(x.kickoff))[0];
      identity.currentTeamId = latest.team_id;
    }

    // Assign each identity the existing row that already holds most of its
    // appearances (and isn't claimed by a bigger identity).
    const claimed = new Set();
    for (const identity of identities.sort((x, y) => y.apps.length - x.apps.length)) {
      const countByRow = new Map();
      for (const a of identity.apps) countByRow.set(a.player_id, (countByRow.get(a.player_id) ?? 0) + 1);
      const bestRow = [...countByRow.entries()]
        .filter(([rowId]) => !claimed.has(rowId))
        .sort((x, y) => y[1] - x[1])[0];
      identity.row = bestRow ? rows.find((p) => p.id === bestRow[0]) : null;
      if (identity.row) claimed.add(identity.row.id);
    }

    // Anything to do for this name?
    const noChange =
      identities.every((idn) =>
        idn.row &&
        idn.apps.every((a) => a.player_id === idn.row.id) &&
        (appsByPlayer.get(idn.row.id) ?? []).length === idn.apps.length &&
        idn.row.slug === idn.slug
      ) && identities.length === rows.length;
    if (noChange) continue;

    identitiesChanged++;
    console.log(`\n[${baseSlug}] "${rows[0].name}" — ${rows.length} row(s) → ${identities.length} identit${identities.length === 1 ? 'y' : 'ies'}:`);
    for (const idn of identities) {
      const teamsLabel = idn.teamIds.map((t) => teamName.get(t) ?? t).join(' → ');
      console.log(`    ${idn.slug}: ${idn.apps.length} app(s) [${teamsLabel}]${idn.row ? ` (keeps row ${idn.row.slug})` : ' (new row)'}`);
    }
    if (!APPLY) continue;

    // 1. Create missing rows
    for (const idn of identities) {
      if (idn.row) continue;
      let slug = idn.slug;
      if (slugTaken.has(slug)) slug = `${slug}-2`;
      const { data: createdRow, error } = await supabase.from('players').insert({
        name: rows[0].name,
        slug,
        position: dominantPosition(idn.apps, null),
        current_team_id: idn.currentTeamId,
        ...statsFromRows(idn.apps),
      }).select('id, slug').single();
      if (error) { console.log(`    [error] creating "${slug}": ${error.message}`); continue; }
      idn.row = { id: createdRow.id, name: rows[0].name, slug: createdRow.slug };
      idn.slug = createdRow.slug;
      slugTaken.add(createdRow.slug);
      rowsCreated++;
    }

    // 2. Move appearances to their identity's row
    for (const idn of identities) {
      if (!idn.row) continue;
      for (const a of idn.apps) {
        if (a.player_id === idn.row.id) continue;
        await moveAppearanceRow(a, idn.row.id);
      }
    }

    // 3. Update kept rows: slug, team, stats; clear profile if identity changed
    for (const idn of identities) {
      if (!idn.row) continue;
      const changed =
        idn.apps.some((a) => a.player_id !== idn.row.id) ||
        (appsByPlayer.get(idn.row.id) ?? []).length !== idn.apps.length;
      let slug = idn.slug;
      if (slug !== idn.row.slug && slugTaken.has(slug)) slug = idn.row.slug; // keep old on collision
      if (slug !== idn.row.slug) { renamed++; slugTaken.add(slug); }
      const { error } = await supabase.from('players').update({
        slug,
        current_team_id: idn.currentTeamId,
        position: dominantPosition(idn.apps, idn.row.position ?? null),
        ...statsFromRows(idn.apps),
        ...(changed ? ENRICHMENT_CLEAR : {}),
        updated_at: new Date().toISOString(),
      }).eq('id', idn.row.id);
      if (error) console.log(`    [error] updating "${idn.row.slug}": ${error.message}`);
    }

    // 4. Delete rows that no identity kept (their appearances moved away)
    const keptIds = new Set(identities.map((idn) => idn.row?.id).filter(Boolean));
    for (const p of rows) {
      if (keptIds.has(p.id)) continue;
      const fallback = identities.find((idn) => idn.row)?.row;
      if (fallback) await repointRatings(p.id, fallback.id);
      const { error } = await supabase.from('players').delete().eq('id', p.id);
      if (error) console.log(`    [error] deleting "${p.slug}": ${error.message}`);
      else { rowsDeleted++; slugTaken.delete(p.slug); }
    }
  }

  console.log(
    `\nDone${APPLY ? '' : ' (dry run)'}. ${identitiesChanged} name(s) regrouped: ` +
    `${rowsCreated} rows created, ${rowsDeleted} deleted, ${renamed} renamed.`
  );
  if (APPLY && identitiesChanged > 0) {
    console.log('\nRegrouped rows had their BSD profile cleared. Re-enrich with:');
    console.log('  node scripts/bsd-sync-players.js --mode=match');
  }
  if (!APPLY && identitiesChanged > 0) console.log('Re-run with --apply to write the changes.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
