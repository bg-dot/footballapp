import { ImageResponse } from 'next/og'
import { SITE_DESCRIPTION } from '@/lib/site'

export const alt = '90X — Track Football. Share Football.'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// Site-wide default OG card (pages without their own opengraph-image fall
// back to this). Dark ticket palette to match the app.
export default function Image() {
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
          Track Football. Share Football.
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
          {SITE_DESCRIPTION}
        </div>
      </div>
    ),
    { ...size }
  )
}
