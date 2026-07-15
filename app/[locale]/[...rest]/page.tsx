import { notFound } from 'next/navigation'

// Catch-all so unmatched paths inside a locale trigger the [locale]
// not-found boundary (giving a localized 404) instead of Next's default.
export default function CatchAll() {
  notFound()
}
