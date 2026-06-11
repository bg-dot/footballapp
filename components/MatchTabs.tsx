'use client'

import { useState, type ReactNode } from 'react'

export type MatchTab = {
  key: string
  label: string
  content: ReactNode
}

export default function MatchTabs({ tabs }: { tabs: MatchTab[] }) {
  const [active, setActive] = useState(tabs[0]?.key)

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
              onClick={() => setActive(t.key)}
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
      {tabs.map(t => (
        <div key={t.key} style={{ display: t.key === active ? 'block' : 'none' }}>
          {t.content}
        </div>
      ))}
    </div>
  )
}
