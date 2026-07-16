// ============================================================
// Match highlight video lookup — YouTube Data API v3
// Usage: node scripts/sync-highlights.js [--days=N]
//
// Copyright safety: only ever attaches videos from the hardcoded CHANNELS
// allowlist below — verified official rights-holder channels, never
// YouTube's open search.list (which could surface an unauthorized
// re-upload). Uses playlistItems.list against each channel's uploads
// playlist instead (1 quota unit vs 100 for search.list), matching titles
// to finished matches by team name + date proximity to kickoff.
//
// Before relying on this in production: visit each channel's youtube.com
// URL below and confirm the handle/username still resolves to that
// channel — a wrong value just means that competition's matches are
// silently skipped (channels.list returns nothing), never a wrong match.
// Some tracked competitions (Serie A, Eredivisie, Liga Portugal, World Cup)
// have no confirmed free official highlights channel and are intentionally
// left out — those matches simply keep showing the static stadium photo.
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY;
const API_BASE = 'https://www.googleapis.com/youtube/v3';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const CHANNELS = [
  { handle: 'trtspor', competitionSlugs: ['super-lig'] }, // youtube.com/@trtspor
  { handle: 'UCL-uefachampionsleague', competitionSlugs: ['champions-league', 'europa-league', 'conference-league'] }, // youtube.com/@UCL-uefachampionsleague — covers all three UEFA club competitions
  { handle: 'premierleague', competitionSlugs: ['premier-league'] }, // youtube.com/premierleague
  { handle: 'bundesliga', competitionSlugs: ['bundesliga'] }, // youtube.com/bundesliga
  { handle: 'ligue1', competitionSlugs: ['ligue-1'] }, // youtube.com/ligue1 — UNVERIFIED: web research found multiple distinct Ligue 1-branded channels (current @Ligue1 "McDonald's", separate @Ligue1official "Uber Eats", legacy user/ligue1fr); confirm this resolves to the intended one before relying on it
  { username: 'laliga', competitionSlugs: ['la-liga'] }, // youtube.com/user/laliga — legacy username, not a @handle
  { handle: 'ssport', competitionSlugs: ['serie-a', 'la-liga', 'bundesliga'] }, // youtube.com/ssport — S Sport Türkiye, official Turkish rights-holder posting "maç özeti" summaries. Net-new Serie A coverage (no other channel serves it) + backup for la-liga/bundesliga (harmless: the loop fills only matches still missing a video). Turkish titles, but standard club-name substring match is language-agnostic. NOTE: Turkish broadcast rights shift by season — if a league leaves SSPORT it silently stops matching (never a wrong video), so recheck periodically.
];

async function apiFetch(endpoint, params = {}) {
  const url = new URL(`${API_BASE}/${endpoint}`);
  url.searchParams.set('key', YOUTUBE_API_KEY);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`YouTube API ${endpoint} failed: ${res.status} ${await res.text()}`);
  return res.json();
}

// 1 quota unit — resolves a channel handle/username to its uploads playlist id.
async function resolveUploadsPlaylist(channel) {
  // The Data API's forHandle param expects a leading @ (e.g. "@google");
  // normalize regardless of how the handle is written in CHANNELS above.
  const params = channel.handle
    ? { part: 'contentDetails', forHandle: `@${channel.handle.replace(/^@/, '')}` }
    : { part: 'contentDetails', forUsername: channel.username };
  const json = await apiFetch('channels', params);
  const item = json.items?.[0];
  if (!item) {
    console.warn(`[highlights] channel not found: ${channel.handle ?? channel.username} — skipping (verify the handle is still correct)`);
    return null;
  }
  return item.contentDetails.relatedPlaylists.uploads;
}

// 1 quota unit per page — the channel's most recent uploads.
async function fetchRecentUploads(playlistId, maxItems = 50) {
  const json = await apiFetch('playlistItems', {
    part: 'snippet',
    playlistId,
    maxResults: String(maxItems),
  });
  return (json.items ?? []).map(it => ({
    videoId: it.snippet.resourceId.videoId,
    title: it.snippet.title,
    publishedAt: it.snippet.publishedAt,
  }));
}

function normalize(s) {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

// A video "matches" a fixture if its title contains both team names
// (order-invariant — upload titles vary between "A - B" and "A vs B") and
// it was published within 3 days of kickoff.
function findMatch(uploads, homeTeam, awayTeam, kickoffAt) {
  const home = normalize(homeTeam);
  const away = normalize(awayTeam);
  if (!home || !away) return null;
  const kickoff = new Date(kickoffAt).getTime();
  const THREE_DAYS = 3 * 86400_000;

  return uploads.find(u => {
    const title = normalize(u.title);
    if (!title.includes(home) || !title.includes(away)) return false;
    const published = new Date(u.publishedAt).getTime();
    return Math.abs(published - kickoff) <= THREE_DAYS;
  }) ?? null;
}

async function syncHighlights(daysBack) {
  if (!YOUTUBE_API_KEY) {
    console.warn('[highlights] YOUTUBE_API_KEY not set — skipping (add the repo secret to enable this job)');
    return;
  }

  const since = new Date();
  since.setDate(since.getDate() - daysBack);

  const { data: matches, error: matchesError } = await supabase
    .from('matches')
    .select(`
      id, kickoff_at,
      home_team:teams!matches_home_team_id_fkey(name),
      away_team:teams!matches_away_team_id_fkey(name),
      season:seasons(competition:competitions(slug))
    `)
    .eq('status', 'finished')
    .is('youtube_video_id', null)
    .gte('kickoff_at', since.toISOString());

  if (matchesError) {
    console.error('[highlights] failed to fetch candidate matches:', matchesError.message);
    return;
  }

  if (!matches || matches.length === 0) {
    console.log('[highlights] no recent finished matches missing a video');
    return;
  }

  // Group by competition so each channel's uploads are fetched once per
  // run, not once per match.
  const bySlug = new Map();
  for (const m of matches) {
    const slug = m.season?.competition?.slug;
    if (!slug) continue;
    if (!bySlug.has(slug)) bySlug.set(slug, []);
    bySlug.get(slug).push(m);
  }

  let attached = 0;
  for (const channel of CHANNELS) {
    const slugsWithMatches = channel.competitionSlugs.filter(s => bySlug.has(s));
    if (slugsWithMatches.length === 0) continue;

    // One channel's failure (bad key, quota, network blip) shouldn't abort
    // every other channel's lookups for this run.
    try {
      const uploadsPlaylist = await resolveUploadsPlaylist(channel);
      if (!uploadsPlaylist) continue;
      const uploads = await fetchRecentUploads(uploadsPlaylist);

      for (const slug of slugsWithMatches) {
        for (const match of bySlug.get(slug)) {
          const found = findMatch(uploads, match.home_team?.name ?? '', match.away_team?.name ?? '', match.kickoff_at);
          if (!found) continue;
          const { error } = await supabase
            .from('matches')
            .update({ youtube_video_id: found.videoId })
            .eq('id', match.id);
          if (!error) {
            attached++;
            console.log(`[highlights] ${match.home_team?.name} vs ${match.away_team?.name} -> ${found.videoId}`);
          } else {
            console.warn(`[highlights] failed to save for match ${match.id}:`, error.message);
          }
        }
      }
    } catch (err) {
      console.warn(`[highlights] channel ${channel.handle ?? channel.username} failed — skipping:`, err.message);
    }
    await new Promise(r => setTimeout(r, 300));
  }

  console.log(`[highlights] done — ${attached} video(s) attached`);
}

const daysArg = process.argv.find(a => a.startsWith('--days='))?.split('=')[1];
syncHighlights(daysArg ? parseInt(daysArg, 10) : 3);
