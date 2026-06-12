// Keep in sync with scripts/sync-players.js — used to derive a player's
// `players.slug` from their lineup name so links can be built without a DB lookup.
export function slugifyPlayerName(name: string): string {
  return name
    .normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
