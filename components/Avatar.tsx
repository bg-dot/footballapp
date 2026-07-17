import type { CSSProperties } from 'react'
import { accentFor } from '@/lib/palette'

// Shared user-avatar circle (image or initial fallback) — replaces ~10
// near-identical hand-rolled copies across the app. `variant="accent"`
// picks a stable per-username color (feed/editorial style); the default
// "static" variant keeps the house #2a2a2a/#8a8278 look. `background`/
// `color` override either variant for call sites with a different theme
// (e.g. the profile header's lighter #2e2e2e/#525050).
export default function Avatar({
  url,
  username,
  size = 32,
  variant = 'static',
  background,
  color,
  style,
}: {
  url?: string | null
  username?: string | null
  size?: number
  variant?: 'static' | 'accent'
  background?: string
  color?: string
  style?: CSSProperties
}) {
  const name = username && username.length > 0 ? username : '?'
  const initial = name[0].toUpperCase()
  const bg = background ?? (variant === 'accent' ? accentFor(name) : '#2a2a2a')
  const fg = color ?? (variant === 'accent' ? '#fff' : '#8a8278')

  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        src={url}
        alt={name}
        style={{
          width: size, height: size, borderRadius: '50%',
          objectFit: 'cover', flexShrink: 0,
          ...style,
        }}
      />
    )
  }

  return (
    <span style={{
      width: size, height: size, borderRadius: '50%',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.45, fontWeight: 600, lineHeight: 1,
      background: bg, color: fg, flexShrink: 0,
      ...style,
    }}>
      {initial}
    </span>
  )
}
