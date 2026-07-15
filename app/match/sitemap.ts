import type { MetadataRoute } from 'next'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { siteUrl } from '@/lib/site'
import { countMatches, MATCH_SITEMAP_SHARD_SIZE } from '@/lib/sitemap-data'

// Sharded sitemap for match pages — serves at /match/sitemap/[id].xml.
// robots.ts enumerates the shard URLs so crawlers can find every shard.
export const revalidate = 86400

export async function generateSitemaps() {
  try {
    const total = await countMatches()
    const shards = Math.max(1, Math.ceil(total / MATCH_SITEMAP_SHARD_SIZE))
    return Array.from({ length: shards }, (_, id) => ({ id }))
  } catch {
    return [{ id: 0 }]
  }
}

export default async function sitemap(props: {
  id: Promise<string>
}): Promise<MetadataRoute.Sitemap> {
  const shard = Number(await props.id)
  if (!Number.isInteger(shard) || shard < 0) return []

  const base = siteUrl()
  const supabase = createSupabaseAdminClient()

  // Stable ordering (kickoff, then id as tiebreak) keeps shard membership
  // consistent between requests. Page in 1000-row chunks (Supabase per-request cap).
  const CHUNK = 1000
  const start = shard * MATCH_SITEMAP_SHARD_SIZE
  const entries: MetadataRoute.Sitemap = []

  try {
    for (let offset = 0; offset < MATCH_SITEMAP_SHARD_SIZE; offset += CHUNK) {
      const from = start + offset
      const { data, error } = await supabase
        .from('matches')
        .select('id, kickoff_at, status')
        .order('kickoff_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + CHUNK - 1)
      if (error || !data || data.length === 0) break

      entries.push(
        ...data.map(m => ({
          url: `${base}/match/${m.id}`,
          alternates: {
            languages: { en: `${base}/match/${m.id}`, tr: `${base}/tr/match/${m.id}` },
          },
          lastModified: m.kickoff_at ? new Date(m.kickoff_at) : undefined,
          changeFrequency:
            m.status === 'scheduled' || m.status === 'live'
              ? ('hourly' as const)
              : ('monthly' as const),
          priority: 0.7,
        }))
      )
      if (data.length < CHUNK) break
    }
  } catch { /* partial shard is still valid */ }

  return entries
}
