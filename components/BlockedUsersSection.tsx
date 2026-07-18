'use client'

import { useEffect, useState } from 'react'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'
import Link from './LocaleLink'

type BlockedRow = {
  blocked_id: string
  user: { username: string } | null
}

// Settings-page list of users you've blocked, with an inline unblock action.
// Reads directly via RLS (own-row policy in the moderation migration), same
// pattern as EmailPreferences.
export default function BlockedUsersSection({
  userId,
  t,
}: {
  userId: string
  t: { title: string; empty: string; unblock: string }
}) {
  const [supabase] = useState(createSupabaseBrowserClient)
  const [rows, setRows] = useState<BlockedRow[] | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase
        .from('blocked_users')
        .select('blocked_id, user:users!blocked_users_blocked_id_fkey(username)')
        .eq('blocker_id', userId)
        .order('created_at', { ascending: false })
      if (error) return
      setRows((data ?? []) as unknown as BlockedRow[])
    }
    load()
  }, [supabase, userId])

  async function unblock(blockedId: string) {
    setBusyId(blockedId)
    try {
      await fetch('/api/block-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: blockedId }),
      })
      setRows(current => current?.filter(row => row.blocked_id !== blockedId) ?? null)
    } finally {
      setBusyId(null)
    }
  }

  if (!rows) return null

  return (
    <div style={{ marginTop: '36px', paddingTop: '28px', borderTop: '1px solid #2e2e2e' }}>
      <h2 style={{ fontFamily: 'Georgia, serif', fontSize: '17px', fontWeight: 700, color: '#eee8dc', marginBottom: '14px' }}>
        {t.title}
      </h2>
      {rows.length === 0 ? (
        <p style={{ fontSize: '13px', color: '#6a6460' }}>{t.empty}</p>
      ) : (
        rows.map(row => (
          <div key={row.blocked_id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0' }}>
            <Link href={`/members/${row.user?.username}`} style={{ fontSize: '14px', color: '#ddd8cc' }}>
              {row.user?.username ?? '—'}
            </Link>
            <button
              onClick={() => unblock(row.blocked_id)}
              disabled={busyId === row.blocked_id}
              style={{
                fontSize: '12px',
                fontWeight: 600,
                color: '#8a8278',
                background: 'none',
                border: '1px solid #3a3a3a',
                borderRadius: '4px',
                padding: '5px 12px',
                cursor: busyId === row.blocked_id ? 'not-allowed' : 'pointer',
                opacity: busyId === row.blocked_id ? 0.6 : 1,
              }}
            >
              {t.unblock}
            </button>
          </div>
        ))
      )}
    </div>
  )
}
