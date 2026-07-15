'use client'

import { useState, type ReactNode } from 'react'

export type MatchTab = {
  key: string
  label: string
  content: ReactNode
}

export default function MatchTabs({ tabs }: { tabs: MatchTab[] }) {
  const [active, setActive] = useState(tabs[0]?.key)
  // Mount a tab's content the first time it's opened, then keep it mounted
  // (display:none when inactive) so switching back doesn't lose local state
  // (e.g. a draft review). Tabs never opened are never mounted at all —
  // that's the DOM-weight win, since e.g. the lineup pitch view alone is
  // ~100+ nodes that a "Community"-only visit shouldn't pay for.
  const [visited, setVisited] = useState(() => new Set([tabs[0]?.key]))

  function activate(key: string) {
    setActive(key)
    setVisited(prev => (prev.has(key) ? prev : new Set(prev).add(key)))
  }

  return (
    <div>
      <div style={{
        display: 'flex',
        gap: '4px',
        borderBottom: '1px solid #2e2e2e',
        marginBottom: '28px',
      }}>
        {tabs.map(t => {
          const isActive = t.key === active
          return (
            <button
              key={t.key}
              onClick={() => activate(t.key)}
              style={{
                background: 'none',
                border: 'none',
                borderBottom: isActive ? '2px solid #c8782a' : '2px solid transparent',
                marginBottom: '-1px',
                padding: '10px 16px',
                cursor: 'pointer',
                fontFamily: 'Georgia, serif',
                fontSize: '14px',
                fontWeight: 700,
                color: isActive ? '#eee8dc' : '#6a6460',
                letterSpacing: '0.02em',
              }}
            >
              {t.label}
            </button>
          )
        })}
      </div>
      {tabs.filter(t => visited.has(t.key)).map(t => (
        <div key={t.key} style={{ display: t.key === active ? 'block' : 'none' }}>
          {t.content}
        </div>
      ))}
    </div>
  )
}
