// Single source of truth for the site's absolute URL.
//
// Resolution order:
//   1. NEXT_PUBLIC_SITE_URL — future custom production domain.
//   2. The current stable public domain. Preview deployments deliberately use
//      this too, so canonicals, sitemaps and social cards never advertise a
//      temporary deployment hostname.
export function siteUrl(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL
  return 'https://ninetyplusarchive.vercel.app'
}

export const SITE_NAME = '90X'
export const SITE_TITLE = '90X - Track Football. Share Football.'
export const SITE_DESCRIPTION =
  'The football match diary. Track every match you watch, rate it, review it and share it.'
