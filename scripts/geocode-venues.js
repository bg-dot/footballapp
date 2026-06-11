// ============================================================
// Venue geocoder — fills the `venues` table with coordinates
// for every distinct stadium name found in `matches.venue`.
//
// Usage:
//   node scripts/geocode-venues.js            # geocode venues not yet attempted
//   node scripts/geocode-venues.js --retry    # also retry previously failed ones
//   node scripts/geocode-venues.js --limit=50 # cap how many to geocode this run
//
// Uses OpenStreetMap Nominatim (free, 1 request/second policy — the
// script sleeps between requests, so a full first run over a few
// hundred stadiums takes a few minutes). Safe to re-run any time;
// already-geocoded venues are skipped.
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const USER_AGENT = 'footlog-venue-geocoder/1.0 (90x football app)';

const args = process.argv.slice(2);
const retry = args.includes('--retry');
const limitArg = args.find((a) => a.startsWith('--limit='));
const limit = limitArg ? parseInt(limitArg.split('=')[1], 10) : Infinity;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function geocode(name) {
  const url = `${NOMINATIM}?q=${encodeURIComponent(name)}&format=jsonv2&limit=1&addressdetails=1`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  const results = await res.json();
  if (!Array.isArray(results) || results.length === 0) return null;
  const r = results[0];
  const addr = r.address ?? {};
  return {
    lat: parseFloat(r.lat),
    lng: parseFloat(r.lon),
    city: addr.city ?? addr.town ?? addr.village ?? addr.municipality ?? null,
    country: addr.country ?? null,
  };
}

async function distinctVenues() {
  // Page through matches to collect distinct venue names (Supabase has no
  // SELECT DISTINCT via the JS client without an RPC).
  const names = new Set();
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('matches')
      .select('venue')
      .not('venue', 'is', null)
      .range(from, from + pageSize - 1);
    if (error) throw error;
    for (const row of data) if (row.venue) names.add(row.venue.trim());
    if (data.length < pageSize) break;
  }
  return [...names];
}

async function main() {
  const names = await distinctVenues();
  console.log(`Found ${names.size ?? names.length} distinct venue names in matches.`);

  const { data: existing, error } = await supabase
    .from('venues')
    .select('name, lat, geocoded_at');
  if (error) throw error;
  const byName = new Map(existing.map((v) => [v.name, v]));

  const todo = names.filter((n) => {
    const v = byName.get(n);
    if (!v) return true;                       // never seen
    if (v.lat != null) return false;           // already geocoded
    return retry ? true : v.geocoded_at == null; // failed before → only with --retry
  });
  console.log(`${todo.length} venues to geocode${retry ? ' (including retries)' : ''}.`);

  let ok = 0;
  let miss = 0;
  for (const name of todo.slice(0, limit)) {
    let result = null;
    try {
      result = await geocode(name);
      // Stadium names are often ambiguous on their own; a literal miss is
      // common, so retry once with a football-flavoured query.
      if (!result) result = await geocode(`${name} stadium`);
    } catch (e) {
      console.log(`  [error] ${name}: ${e.message}`);
    }

    const row = {
      name,
      geocoded_at: new Date().toISOString(),
      ...(result
        ? { lat: result.lat, lng: result.lng, city: result.city, country: result.country }
        : {}),
    };
    const { error: upErr } = await supabase
      .from('venues')
      .upsert(row, { onConflict: 'name' });
    if (upErr) {
      console.log(`  [db error] ${name}: ${upErr.message}`);
    } else if (result) {
      ok++;
      console.log(`  [ok] ${name} → ${result.country ?? '?'} (${result.lat.toFixed(3)}, ${result.lng.toFixed(3)})`);
    } else {
      miss++;
      console.log(`  [miss] ${name} — no result`);
    }
    await sleep(1100); // Nominatim usage policy: max 1 req/s
  }

  console.log(`\nDone. ${ok} geocoded, ${miss} not found.`);
  if (miss > 0) {
    console.log('Misses can be fixed manually in the venues table, or re-run with --retry later.');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
