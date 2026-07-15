import type { createSupabaseAdminClient } from './supabase-server'

// "Team A vs Team B" or "Team A - Team B" (the common Turkish match-listing
// separator) for head-to-head search. Requires whitespace around the
// separator so team names are never mistaken for it.
const VS_PATTERN = /^(.+?)\s+(?:vs\.?|-)\s+(.+)$/i

export function parseVsQuery(q: string): { teamA: string; teamB: string } | null {
  const m = q.match(VS_PATTERN)
  if (!m) return null
  return { teamA: m[1].trim(), teamB: m[2].trim() }
}

// Broad substring match returning every plausibly-matching team id (not a
// ranked top-N) — used to resolve "Arsenal" to every team whose name
// contains it before filtering matches by those ids.
export async function getTeamIds(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  name: string
): Promise<string[]> {
  const { data } = await supabase
    .from('teams')
    .select('id')
    .ilike('name', `%${name}%`)
    .limit(20)
  return data?.map(t => t.id) ?? []
}
