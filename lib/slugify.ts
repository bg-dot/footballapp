// Keep in sync with scripts/sync-players.js — used to derive a player's
// `players.slug` from their lineup name so links can be built without a DB lookup.
export function slugifyPlayerName(name: string): string {
  return name
    .normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

// Lineup names like "J. Martinez" are too ambiguous to identify a player
// globally — several different people share them. Those players are keyed
// per team (slug gets a team suffix in sync-players.js), and links built
// from lineups carry a ?team= hint so the player page can pick the right
// row (see resolvePlayerSlug in app/players/[slug]/page.tsx).
export function isAbbreviatedPlayerName(name: string): boolean {
  return /^\p{L}\.\s/u.test(name.trim())
}
