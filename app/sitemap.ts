import type { MetadataRoute } from 'next'
import { siteUrl } from '@/lib/site'
import { fetchAllRows } from '@/lib/sitemap-data'

// Main sitemap: static routes + leagues, players, public lists and member
// profiles. Match pages live in their own sharded sitemap (app/match/sitemap.ts)
// because they outnumber everything else combined.
export const revalidate = 86400

const STATIC_PATHS = [
  '',
  '/matches',
  '/leagues',
  '/players',
  '/lists',
  '/members',
  '/feed',
  '/daily',
  '/game',
  '/world-cup',
  '/about',
  '/contact',
  '/terms',
  '/privacy',
]

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl()
  const now = new Date()

  const entries: MetadataRoute.Sitemap = STATIC_PATHS.map(path => ({
    url: `${base}${path}`,
    lastModified: now,
    changeFrequency: path === '' || path === '/matches' ? 'hourly' : 'daily',
    priority: path === '' ? 1 : 0.8,
  }))

  // Each block is independent: if one table read fails the rest of the
  // sitemap still ships (and the build works without DB credentials).
  try {
    const leagues = await fetchAllRows<{ slug: string }>('competitions', 'id, slug', 1000)
    entries.push(
      ...leagues.map(l => ({
        url: `${base}/leagues/${l.slug}`,
        changeFrequency: 'daily' as const,
        priority: 0.9,
      }))
    )
  } catch { /* skip on failure */ }

  try {
    const players = await fetchAllRows<{ slug: string }>('players', 'id, slug', 40_000)
    entries.push(
      ...players.map(p => ({
        url: `${base}/players/${p.slug}`,
        changeFrequency: 'weekly' as const,
        priority: 0.6,
      }))
    )
  } catch { /* skip on failure */ }

  try {
    const users = await fetchAllRows<{ username: string }>('users', 'id, username', 20_000)
    entries.push(
      ...users
        .filter(u => u.username)
        .map(u => ({
          url: `${base}/members/${u.username}`,
          changeFrequency: 'weekly' as const,
          priority: 0.4,
        }))
    )
  } catch { /* skip on failure */ }

  try {
    const lists = await fetchAllRows<{ id: string }>('user_lists', 'id', 10_000, {
      column: 'is_public',
      value: true,
    })
    entries.push(
      ...lists.map(l => ({
        url: `${base}/lists/${l.id}`,
        changeFrequency: 'weekly' as const,
        priority: 0.5,
      }))
    )
  } catch { /* skip on failure */ }

  return entries
}
