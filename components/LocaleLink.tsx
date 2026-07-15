'use client'

import Link from 'next/link'
import { useLocaleHref } from '@/lib/i18n/client'

// Locale-aware <Link>: prefixes internal hrefs with /tr on the Turkish site
// (English stays unprefixed). External/absolute URLs pass through untouched.
export default function LocaleLink({
  href,
  ...rest
}: React.ComponentProps<typeof Link> & { href: string }) {
  const localeHref = useLocaleHref()
  const localized = href.startsWith('/') ? localeHref(href) : href
  return <Link href={localized} {...rest} />
}
