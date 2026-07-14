// Single source of truth for the site's absolute URL.
//
// Resolution order:
//   1. NEXT_PUBLIC_SITE_URL — set this to the production domain (e.g.
//      https://90x.app). Required for correct canonicals/OG URLs in prod.
//   2. VERCEL_URL — preview deployments get a working absolute URL for free.
//   3. localhost — local dev.
export function siteUrl(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`
  return 'http://localhost:3000'
}

export const SITE_NAME = '90X'
export const SITE_TITLE = '90X - Track Football. Share Football.'
export const SITE_DESCRIPTION =
  'The football match diary. Track every match you watch, rate it, review it and share it.'
