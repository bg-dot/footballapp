import { ImageResponse } from 'next/og'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'

export const alt = 'Post on 90X'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// Public link previews deliberately avoid loading user-authored text or avatar
// data. The destination page remains the source of truth after navigation.
export default async function Image({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  return new ImageResponse(
    (
      <div style={{
        width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        background: 'linear-gradient(135deg, #14181c 0%, #1d242b 60%, #14181c 100%)',
        color: '#eee8dc',
      }}>
        <div style={{ display: 'flex', fontSize: 150, fontWeight: 700 }}>
          90<span style={{ color: '#e8112d' }}>X</span>
        </div>
        <div style={{ display: 'flex', fontSize: 42, marginTop: 18, color: '#a09888' }}>
          {locale === 'tr' ? "90X'te bir futbol paylaşımı" : 'A football post on 90X'}
        </div>
      </div>
    ),
    { ...size }
  )
}
