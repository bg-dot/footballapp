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

// Builds the PostgREST `.or()` filter for searching players by a free-text
// query. Player names carry accents ("Mbappé"), but ILIKE doesn't fold them,
// so a plain `name.ilike.%mbappe%` never matches. We also match the
// accent-free `slug` ("k-mbappe"), so "mbappe" finds "K. Mbappé" and an
// accented query still hits accent-free rows. Commas/parens/dots would break
// PostgREST's filter syntax, so they're stripped. Use with `.or(...)`.
export function playerSearchOrFilter(q: string): string | null {
  const safe = q.replace(/[,().]/g, ' ').trim()
  const slugQ = slugifyPlayerName(q)
  const clauses: string[] = []
  if (safe) clauses.push(`name.ilike.%${safe}%`)
  if (slugQ) clauses.push(`slug.ilike.%${slugQ}%`)
  return clauses.length > 0 ? clauses.join(',') : null
}
