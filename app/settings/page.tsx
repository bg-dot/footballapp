'use client'
import { createBrowserClient } from '@supabase/ssr'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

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

function cooldownLabel(changedAt: string | null): string | null {
  if (!changedAt) return null
  const diff = Date.now() - new Date(changedAt).getTime()
  const remaining = 24 * 3600 * 1000 - diff
  if (remaining <= 0) return null
  const hours = Math.ceil(remaining / 3600000)
  return `Next change available in ${hours}h`
}

export default function SettingsPage() {
  const router = useRouter()
  const [supabase] = useState(() => createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  ))
  const [username, setUsername] = useState('')
  const [bio, setBio] = useState('')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [usernameCooldown, setUsernameCooldown] = useState<string | null>(null)
  const [avatarCooldown, setAvatarCooldown] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)
  const [initializing, setInitializing] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) { router.push('/login'); return }
      setUserId(session.user.id)

      supabase
        .from('users')
        .select('username, bio, avatar_url, username_changed_at, avatar_changed_at')
        .eq('id', session.user.id)
        .single()
        .then(({ data }) => {
          if (data?.username) setUsername(data.username)
          if (data?.bio) setBio(data.bio)
          if (data?.avatar_url) setAvatarUrl(data.avatar_url)
          setUsernameCooldown(cooldownLabel(data?.username_changed_at ?? null))
          setAvatarCooldown(cooldownLabel(data?.avatar_changed_at ?? null))
          setInitializing(false)
        })
    })
  }, [supabase, router])

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setAvatarFile(file)
    setAvatarPreview(URL.createObjectURL(file))
    setSuccess(false)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!userId) return
    setLoading(true)
    setError(null)
    setSuccess(false)

    let finalAvatarUrl: string | null | undefined = avatarFile ? null : undefined

    if (avatarFile) {
      const ext = avatarFile.name.split('.').pop()
      const path = `${userId}/avatar.${ext}`
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, avatarFile, { upsert: true })

      if (uploadError) {
        setError('Photo upload failed: ' + uploadError.message)
        setLoading(false)
        return
      }

      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(path)
      finalAvatarUrl = publicUrl + '?t=' + Date.now()
    }

    const body: Record<string, any> = { username, bio }
    if (finalAvatarUrl !== undefined) body.avatar_url = finalAvatarUrl

    const res = await fetch('/api/update-profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json = await res.json()

    if (!res.ok) {
      setError(json.error)
      setLoading(false)
      return
    }

    if (finalAvatarUrl) setAvatarUrl(finalAvatarUrl)
    setAvatarFile(null)
    setAvatarPreview(null)
    setSuccess(true)
    setLoading(false)
    router.refresh()
  }

  const displayAvatar = avatarPreview || avatarUrl

  if (initializing) {
    return (
      <div style={{ minHeight: 'calc(100vh - 120px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ fontSize: '13px', color: '#525050' }}>Loading…</div>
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
          <Link href="/" style={{ color: '#6a6460' }}>Home</Link>
          <span style={{ margin: '0 6px' }}>›</span>
          <span style={{ color: '#a09888' }}>Settings</span>
        </div>

        <h1 style={{
          fontFamily: 'Georgia, serif',
          fontSize: '22px',
          fontWeight: 700,
          color: '#eee8dc',
          marginBottom: '28px',
        }}>
          Profile Settings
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
              Profile updated successfully.
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {/* Avatar */}
            <div style={{ marginBottom: '24px' }}>
              <label style={labelStyle}>Profile photo</label>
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
                    <img src={displayAvatar} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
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
                    {displayAvatar ? 'Change photo' : 'Upload photo'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      disabled={!!avatarCooldown}
                      style={{ display: 'none' }}
                    />
                  </label>
                  {avatarFile && (
                    <div style={{ fontSize: '11px', color: '#8a8278', marginTop: '4px' }}>
                      {avatarFile.name}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Username */}
            <div style={{ marginBottom: '24px' }}>
              <label style={labelStyle}>Username</label>
              <input
                type="text"
                value={username}
                onChange={e => { setUsername(e.target.value); setSuccess(false) }}
                required
                minLength={2}
                maxLength={30}
                style={inputStyle}
              />
              <div style={{ fontSize: '11px', color: usernameCooldown ? '#c8782a' : '#525050', marginTop: '5px' }}>
                {usernameCooldown ?? 'Letters, numbers and underscores only'}
              </div>
            </div>

            {/* Bio */}
            <div style={{ marginBottom: '24px' }}>
              <label style={labelStyle}>Bio</label>
              <textarea
                value={bio}
                onChange={e => { setBio(e.target.value); setSuccess(false) }}
                maxLength={200}
                rows={3}
                placeholder="Tell others about yourself…"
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
              {loading ? 'Saving…' : 'Save changes'}
            </button>
          </form>
        </div>

        <div style={{ marginTop: '20px', textAlign: 'center' }}>
          <Link href={`/members/${username}`} style={{ fontSize: '13px', color: '#8a8278' }}>
            View your public profile →
          </Link>
        </div>
      </div>
    </div>
  )
}
