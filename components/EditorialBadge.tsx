'use client'
import { useMessages } from '@/lib/i18n/client'

// Marks content from the official 90X account (users.is_editorial) so seeded
// discussion starters and prompts read as transparently curated, not
// organic — see docs/product-review-roadmap.md P0 0.6.
export default function EditorialBadge() {
  const { common } = useMessages()
  return (
    <span
      title={common.official}
      aria-label={common.official}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '15px',
        height: '15px',
        borderRadius: '50%',
        background: '#3358e0',
        color: '#fff',
        fontSize: '10px',
        fontWeight: 700,
        flexShrink: 0,
        lineHeight: 1,
      }}
    >
      ✓
    </span>
  )
}
