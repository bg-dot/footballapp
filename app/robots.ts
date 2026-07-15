import type { MetadataRoute } from 'next'
import { siteUrl } from '@/lib/site'
import { countMatches, MATCH_SITEMAP_SHARD_SIZE } from '@/lib/sitemap-data'

export const revalidate = 86400

export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = siteUrl()

  // Match pages are sharded (app/match/sitemap.ts); crawlers only discover
  // shards that are listed here, so enumerate them from the live count.
  let shardUrls: string[] = []
  try {
    const shards = Math.max(1, Math.ceil((await countMatches()) / MATCH_SITEMAP_SHARD_SIZE))
    shardUrls = Array.from({ length: shards }, (_, i) => `${base}/match/sitemap/${i}.xml`)
  } catch {
    shardUrls = [`${base}/match/sitemap/0.xml`]
  }

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/settings',
          '/setup-profile',
          '/login',
          '/signup',
          '/auth/',
          '/tr/settings',
          '/tr/setup-profile',
          '/tr/login',
          '/tr/signup',
          '/tr/welcome',
          '/welcome',
        ],
      },
    ],
    sitemap: [`${base}/sitemap.xml`, ...shardUrls],
  }
}
