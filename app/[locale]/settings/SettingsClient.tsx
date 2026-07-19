'use client'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import TeamPicker, { PickedTeam } from '@/components/TeamPicker'
import EmailPreferences from '@/components/EmailPreferences'
import BlockedUsersSection from '@/components/BlockedUsersSection'
import { PRESET_AVATARS } from '@/lib/avatars'
import { track } from '@/lib/analytics'
import { t as interpolate } from '@/lib/i18n/interpolate'

export type SettingsMessages = {
  home: string
  title: string
  heading: string
  updateSuccess: string
  photoLabel: string
  nextChangeAvailable: string
  uploadPhoto: string
  removePhoto: string
  pickBuiltIn: string
  usernameLabel: string
  usernameHint: string
  favoriteTeamLabel: string
  favoriteTeamHint: string
  bioLabel: string
  bioPlaceholder: string
  saving: string
  saveChanges: string
  viewPublicProfile: string
  loading: string
  uploadError: string
  networkError: string
  saveError: string
  avatarAlt: string
  email: {
    title: string
    weeklyDigest: string
    weeklyDigestHint: string
    streakReminders: string
    streakRemindersHint: string
  }
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  background: '#161616',
  border: '1px solid #3a3a3a',
  borderRadius: '4px',
  padding: '10px 12px',
  fontSize: '14px',
  color: '#ddd8cc',
  outline: 'none',
  boxSizing: 'border-box',
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '11px',
  color: '#8a8278',
  fontWeight: 700,
  marginBottom: '6px',
  textTransform: 'uppercase',
  letterSpacing: '0.08em',
}

export default function SettingsClient({
  t,
  blockedUsersT,
}: {
  t: SettingsMessages
  blockedUsersT: { title: string; empty: string; unblock: string }
}) {
  const router = useRouter()
  const [supabase] = useState(createSupabaseBrowserClient)
  const [username, setUsername] = useState('')
  const [bio, setBio] = useState('')
  const [favoriteTeam, setFavoriteTeam] = useState<PickedTeam | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const [presetAvatar, setPresetAvatar] = useState<string | null>(null)
  const [removeAvatar, setRemoveAvatar] = useState(false)
  const [userId, setUserId] = useState<string | null>(null)
  const [usernameCooldown, setUsernameCooldown] = useState<string | null>(null)
  const [avatarCooldown, setAvatarCooldown] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)
  const [initializing, setInitializing] = useState(true)

  function cooldownLabel(changedAt: string | null): string | null {
    if (!changedAt) return null
    const diff = Date.now() - new Date(changedAt).getTime()
    const remaining = 24 * 3600 * 1000 - diff
    if (remaining <= 0) return null
    const hours = Math.ceil(remaining / 3600000)
    return interpolate(t.nextChangeAvailable, { hours })
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) { router.push('/login'); return }
      setUserId(session.user.id)

      async function loadProfile(userId: string) {
        let { data } = await supabase
          .from('users')
          .select('username, bio, avatar_url, username_changed_at, avatar_changed_at, favorite_team:teams(id, name, logo_url)')
          .eq('id', userId)
          .single()
        if (!data) {
          // favorite_team_id column may not exist yet (migration not run)
          const fallback = await supabase
            .from('users')
            .select('username, bio, avatar_url, username_changed_at, avatar_changed_at')
            .eq('id', userId)
            .single()
          data = fallback.data as typeof data
        }
        type ProfileRow = {
          username?: string; bio?: string; avatar_url?: string
          username_changed_at?: string | null; avatar_changed_at?: string | null
          favorite_team?: PickedTeam | null
        }
        const profile = data as ProfileRow | null
        if (profile?.username) setUsername(profile.username)
        if (profile?.bio) setBio(profile.bio)
        if (profile?.avatar_url) setAvatarUrl(profile.avatar_url)
        if (profile?.favorite_team) setFavoriteTeam(profile.favorite_team)
        setUsernameCooldown(cooldownLabel(profile?.username_changed_at ?? null))
        setAvatarCooldown(cooldownLabel(profile?.avatar_changed_at ?? null))
        setInitializing(false)
      }
      loadProfile(session.user.id)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, router])

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setAvatarFile(file)
    setAvatarPreview(URL.createObjectURL(file))
    setPresetAvatar(null)
    setRemoveAvatar(false)
    setSuccess(false)
  }

  function choosePreset(url: string) {
    setPresetAvatar(url)
    setAvatarFile(null)
    setAvatarPreview(null)
    setRemoveAvatar(false)
    setSuccess(false)
  }

  function clearAvatar() {
    setRemoveAvatar(true)
    setPresetAvatar(null)
    setAvatarFile(null)
    setAvatarPreview(null)
    setSuccess(false)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!userId) return
    setLoading(true)
    setError(null)
    setSuccess(false)

    // undefined = leave avatar unchanged; null = remove; string = preset/upload
    let finalAvatarUrl: string | null | undefined = undefined

    if (avatarFile) {
      const fd = new FormData()
      fd.append('file', avatarFile)
      let uploadJson: { url?: string; error?: string }
      try {
        const uploadRes = await fetch('/api/upload-avatar', { method: 'POST', body: fd })
        uploadJson = await uploadRes.json()
        if (!uploadRes.ok) {
          setError(uploadJson.error ?? t.uploadError)
          setLoading(false)
          return
        }
      } catch {
        setError(t.networkError)
        setLoading(false)
        return
      }
      finalAvatarUrl = uploadJson.url
    } else if (presetAvatar) {
      finalAvatarUrl = presetAvatar
    } else if (removeAvatar) {
      finalAvatarUrl = null
    }

    const body: Record<string, string | null> = { username, bio, favorite_team_id: favoriteTeam?.id ?? null }
    if (finalAvatarUrl !== undefined) body.avatar_url = finalAvatarUrl

    let json: { ok?: boolean; error?: string }
    try {
      const res = await fetch('/api/update-profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      json = await res.json()
      if (!res.ok) {
        setError(json.error ?? t.saveError)
        setLoading(false)
        return
      }
    } catch {
      setError(t.networkError)
      setLoading(false)
      return
    }

    if (finalAvatarUrl !== undefined) setAvatarUrl(finalAvatarUrl)
    setAvatarFile(null)
    setAvatarPreview(null)
    setPresetAvatar(null)
    setRemoveAvatar(false)
    setSuccess(true)
    setLoading(false)
    router.refresh()
  }

  const displayAvatar = avatarPreview || presetAvatar || (removeAvatar ? null : avatarUrl)

  if (initializing) {
    return (
      <div style={{ minHeight: 'calc(100vh - 120px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ fontSize: '13px', color: '#525050' }}>{t.loading}</div>
      </div>
    )
  }

  return (
    <div style={{
      minHeight: 'calc(100vh - 120px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '40px 20px',
    }}>
      <div style={{ width: '100%', maxWidth: '420px' }}>
        <div style={{ fontSize: '12px', color: '#6a6460', marginBottom: '16px' }}>
          <Link href="/" style={{ color: '#6a6460' }}>{t.home}</Link>
          <span style={{ margin: '0 6px' }}>›</span>
          <span style={{ color: '#a09888' }}>{t.title}</span>
        </div>

        <h1 style={{
          fontFamily: 'Georgia, serif',
          fontSize: '22px',
          fontWeight: 700,
          color: '#eee8dc',
          marginBottom: '28px',
        }}>
          {t.heading}
        </h1>

        <div style={{
          background: '#222',
          border: '1px solid #2e2e2e',
          borderRadius: '6px',
          padding: '28px 32px',
        }}>
          {error && (
            <div style={{
              background: 'rgba(168,52,40,0.15)',
              border: '1px solid rgba(168,52,40,0.35)',
              color: '#d06858',
              padding: '10px 14px',
              borderRadius: '4px',
              marginBottom: '20px',
              fontSize: '13px',
            }}>
              {error}
            </div>
          )}

          {success && (
            <div style={{
              background: 'rgba(45,90,43,0.2)',
              border: '1px solid rgba(125,201,123,0.3)',
              color: '#7dc97b',
              padding: '10px 14px',
              borderRadius: '4px',
              marginBottom: '20px',
              fontSize: '13px',
            }}>
              {t.updateSuccess}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {/* Avatar */}
            <div style={{ marginBottom: '24px' }}>
              <label style={labelStyle}>{t.photoLabel}</label>
              {avatarCooldown && (
                <div style={{ fontSize: '11px', color: '#c8782a', marginBottom: '6px' }}>{avatarCooldown}</div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                <div style={{
                  width: '72px',
                  height: '72px',
                  borderRadius: '50%',
                  background: '#2a2a2a',
                  border: '2px solid #3a3a3a',
                  overflow: 'hidden',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                  {displayAvatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={displayAvatar} alt={t.avatarAlt} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <span style={{ fontSize: '28px', color: '#525050' }}>👤</span>
                  )}
                </div>
                <div>
                  <label style={{
                    display: 'inline-block',
                    fontSize: '12px',
                    color: avatarCooldown ? '#525050' : '#c8782a',
                    cursor: avatarCooldown ? 'not-allowed' : 'pointer',
                    fontWeight: 600,
                    padding: '6px 14px',
                    border: `1px solid ${avatarCooldown ? '#3a3a3a' : '#c8782a'}`,
                    borderRadius: '3px',
                  }}>
                    {t.uploadPhoto}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      disabled={!!avatarCooldown}
                      style={{ display: 'none' }}
                    />
                  </label>
                  {displayAvatar && (
                    <button
                      type="button"
                      onClick={clearAvatar}
                      style={{
                        display: 'block', marginTop: '6px', fontSize: '12px',
                        color: '#8a8278', background: 'none', border: 'none',
                        cursor: 'pointer', padding: 0,
                      }}
                    >
                      {t.removePhoto}
                    </button>
                  )}
                  {avatarFile && (
                    <div style={{ fontSize: '11px', color: '#8a8278', marginTop: '4px' }}>
                      {avatarFile.name}
                    </div>
                  )}
                </div>
              </div>

              {/* Preset avatars — always available, no upload needed */}
              <div style={{ marginTop: '14px' }}>
                <div style={{ fontSize: '11px', color: '#8a8278', marginBottom: '8px' }}>
                  {t.pickBuiltIn}
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {PRESET_AVATARS.map(url => {
                    const selected = presetAvatar === url || (!avatarPreview && !removeAvatar && avatarUrl === url)
                    return (
                      <button
                        key={url}
                        type="button"
                        onClick={() => choosePreset(url)}
                        style={{
                          width: '40px', height: '40px', borderRadius: '50%',
                          padding: 0, cursor: 'pointer', overflow: 'hidden',
                          border: selected ? '2px solid #c8782a' : '2px solid transparent',
                          background: 'none',
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt="" style={{ width: '100%', height: '100%' }} />
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Username */}
            <div style={{ marginBottom: '24px' }}>
              <label style={labelStyle}>{t.usernameLabel}</label>
              <input
                type="text"
                value={username}
                onChange={e => { setUsername(e.target.value); setSuccess(false) }}
                required
                minLength={3}
                maxLength={30}
                style={inputStyle}
              />
              <div style={{ fontSize: '11px', color: usernameCooldown ? '#c8782a' : '#525050', marginTop: '5px' }}>
                {usernameCooldown ?? t.usernameHint}
              </div>
            </div>

            {/* Favorite team */}
            <div style={{ marginBottom: '24px' }}>
              <label style={labelStyle}>{t.favoriteTeamLabel}</label>
              <TeamPicker value={favoriteTeam} onChange={picked => { setFavoriteTeam(picked); setSuccess(false); if (picked) track('favorite_team_selected') }} />
              <div style={{ fontSize: '11px', color: '#525050', marginTop: '5px' }}>
                {t.favoriteTeamHint}
              </div>
            </div>

            {/* Bio */}
            <div style={{ marginBottom: '24px' }}>
              <label style={labelStyle}>{t.bioLabel}</label>
              <textarea
                value={bio}
                onChange={e => { setBio(e.target.value); setSuccess(false) }}
                maxLength={200}
                rows={3}
                placeholder={t.bioPlaceholder}
                style={{
                  ...inputStyle,
                  resize: 'vertical',
                  lineHeight: 1.5,
                }}
              />
              <div style={{ fontSize: '11px', color: '#525050', marginTop: '5px' }}>
                {bio.length}/200
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{
                width: '100%',
                background: '#c8782a',
                color: '#fff',
                border: 'none',
                borderRadius: '4px',
                padding: '11px',
                fontSize: '14px',
                fontWeight: 600,
                cursor: loading ? 'not-allowed' : 'pointer',
                opacity: loading ? 0.7 : 1,
              }}
            >
              {loading ? t.saving : t.saveChanges}
            </button>
          </form>

          {userId && <EmailPreferences userId={userId} t={t.email} />}
          {userId && <BlockedUsersSection userId={userId} t={blockedUsersT} />}
        </div>

        <div style={{ marginTop: '20px', textAlign: 'center' }}>
          <Link href={`/members/${username}`} style={{ fontSize: '13px', color: '#8a8278' }}>
            {t.viewPublicProfile}
          </Link>
        </div>
      </div>
    </div>
  )
}
