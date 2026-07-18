'use client'

import { useEffect, useState } from 'react'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'

// Email notification toggles on the settings page. Reads/writes
// email_preferences directly via RLS (own-row policies in
// scripts/migrate-email.sql). Renders nothing until the row state is known;
// if the migration hasn't run yet the reads fail silently and the section
// simply doesn't appear.
export type EmailPreferencesMessages = {
  title: string
  weeklyDigest: string
  weeklyDigestHint: string
  streakReminders: string
  streakRemindersHint: string
}

export default function EmailPreferences({ userId, t }: { userId: string; t: EmailPreferencesMessages }) {
  const [supabase] = useState(createSupabaseBrowserClient)
  const [prefs, setPrefs] = useState<{ weekly_digest: boolean; streak_reminders: boolean } | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase
        .from('email_preferences')
        .select('weekly_digest, streak_reminders')
        .eq('user_id', userId)
        .maybeSingle()
      if (error) return
      if (data) {
        setPrefs(data)
      } else {
        // Defaults mirror the table defaults; row is created on first change
        setPrefs({ weekly_digest: true, streak_reminders: true })
      }
    }
    load()
  }, [supabase, userId])

  async function toggle(key: 'weekly_digest' | 'streak_reminders') {
    if (!prefs || saving) return
    const next = { ...prefs, [key]: !prefs[key] }
    setPrefs(next)
    setSaving(true)
    await supabase
      .from('email_preferences')
      .upsert({ user_id: userId, ...next }, { onConflict: 'user_id' })
    setSaving(false)
  }

  if (!prefs) return null

  const row = (key: 'weekly_digest' | 'streak_reminders', label: string, hint: string) => (
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer', marginBottom: '14px' }}>
      <input
        type="checkbox"
        checked={prefs[key]}
        onChange={() => toggle(key)}
        style={{ marginTop: '3px', accentColor: '#c8782a' }}
      />
      <span>
        <span style={{ display: 'block', fontSize: '14px', color: '#ddd8cc', fontWeight: 600 }}>{label}</span>
        <span style={{ display: 'block', fontSize: '12px', color: '#6a6460', marginTop: '2px' }}>{hint}</span>
      </span>
    </label>
  )

  return (
    <div style={{ marginTop: '36px', paddingTop: '28px', borderTop: '1px solid #2e2e2e' }}>
      <h2 style={{ fontFamily: 'Georgia, serif', fontSize: '17px', fontWeight: 700, color: '#eee8dc', marginBottom: '14px' }}>
        {t.title}
      </h2>
      {row('weekly_digest', t.weeklyDigest, t.weeklyDigestHint)}
      {row('streak_reminders', t.streakReminders, t.streakRemindersHint)}
    </div>
  )
}
