import { ImageResponse } from 'next/og'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'

export const alt = '90X — Track Football. Share Football.'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// Locale-aware default OG card. The root app/opengraph-image.tsx only ever
// renders English (it has no [locale] segment to read), so every /tr/* route
// without a more specific opengraph-image fell back to an English card
// (docs/product-review-roadmap.md P1 1.6/1.7) — this overrides it for /tr/*.
export default async function Image({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const dict = await getDictionary(locale)

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #14181c 0%, #1d242b 60%, #14181c 100%)',
          color: '#eee8dc',
        }}
      >
        <div style={{ display: 'flex', fontSize: 160, fontWeight: 700, letterSpacing: '-4px' }}>
          90<span style={{ color: '#e8112d' }}>X</span>
        </div>
        <div style={{ display: 'flex', fontSize: 40, color: '#a09888', marginTop: 12 }}>
          {locale === 'tr' ? 'Futbolu takip et. Futbolu paylaş.' : 'Track Football. Share Football.'}
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: 24,
            color: '#6a6460',
            marginTop: 28,
            maxWidth: 900,
            textAlign: 'center',
          }}
        >
          {dict.meta.siteDescription}
        </div>
      </div>
    ),
    { ...size }
  )
}
