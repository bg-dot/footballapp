'use client'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import TeamPicker, { PickedTeam } from '@/components/TeamPicker'
import { track } from '@/lib/analytics'
import { useLocale, useLocaleHref } from '@/lib/i18n/client'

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

export default function SetupProfilePage() {
  const router = useRouter()
  const locale = useLocale()
  const localeHref = useLocaleHref()
  const tr = locale === 'tr'
  const [supabase] = useState(createSupabaseBrowserClient)
  const [username, setUsername] = useState('')
  const [bio, setBio] = useState('')
  const [favoriteTeam, setFavoriteTeam] = useState<PickedTeam | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [userId, setUserId] = useState<string | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) { router.push(localeHref('/login')); return }
      setUserId(session.user.id)

      supabase
        .from('users')
        .select('username, avatar_url')
        .eq('id', session.user.id)
        .single()
        .then(({ data }) => {
          if (data?.username) setUsername(data.username)
          if (data?.avatar_url) setAvatarUrl(data.avatar_url)
        })
    })
  }, [supabase, router, localeHref])

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setError(tr ? 'Fotoğraf JPG, PNG veya WebP olmalı ve 2 MB’ı geçmemeli.' : 'Photo must be JPG, PNG or WebP and no larger than 2 MB.')
      e.target.value = ''
      return
    }
    setError(null)
    setAvatarFile(file)
    setAvatarPreview(current => {
      if (current) URL.revokeObjectURL(current)
      return URL.createObjectURL(file)
    })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!userId) return
    if (!favoriteTeam) {
      setError(tr ? 'Akışını kişiselleştirmek için favori takımını seç.' : 'Choose your favorite team to personalize your feed.')
      return
    }
    setLoading(true)
    setError(null)

    let finalAvatarUrl = avatarUrl

    if (avatarFile) {
      const extension = avatarFile.type === 'image/png' ? 'png' : avatarFile.type === 'image/webp' ? 'webp' : 'jpg'
      const path = `${userId}/avatar.${extension}`
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, avatarFile, { upsert: true, contentType: avatarFile.type })

      if (uploadError) {
        setError((tr ? 'Fotoğraf yüklenemedi: ' : 'Photo upload failed: ') + uploadError.message)
        setLoading(false)
        return
      }

      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(path)
      finalAvatarUrl = publicUrl
    }

    const res = await fetch('/api/update-profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, bio, avatar_url: finalAvatarUrl, favorite_team_id: favoriteTeam?.id ?? null }),
    })
    const json = await res.json()

    if (!res.ok) {
      setError(json.error)
      setLoading(false)
      return
    }

    track('signup_completed')
    router.push(localeHref('/welcome'))
    router.refresh()
  }

  const displayAvatar = avatarPreview || avatarUrl

  return (
    <div style={{
      minHeight: 'calc(100vh - 120px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '40px 20px',
    }}>
      <div style={{ width: '100%', maxWidth: '400px' }}>
        <h1 style={{
          fontFamily: 'Georgia, serif',
          fontSize: '22px',
          fontWeight: 700,
          color: '#eee8dc',
          marginBottom: '8px',
          textAlign: 'center',
        }}>
          {tr ? 'Profilini oluştur' : 'Set up your profile'}
        </h1>
        <p style={{ fontSize: '13px', color: '#8a8278', textAlign: 'center', marginBottom: '28px' }}>
          {tr ? 'Takımını seç; akışını ilk günden sana göre hazırlayalım.' : 'Pick your team so your feed feels personal from day one.'}
        </p>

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

          <form onSubmit={handleSubmit}>
            {/* Avatar */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '24px', gap: '12px' }}>
              <div style={{
                width: '80px',
                height: '80px',
                borderRadius: '50%',
                background: '#2a2a2a',
                border: '2px solid #3a3a3a',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                {displayAvatar ? (
                  <img src={displayAvatar} alt={tr ? 'Profil fotoğrafı' : 'Profile photo'} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <span style={{ fontSize: '32px', color: '#525050' }}>👤</span>
                )}
              </div>
              <label style={{
                fontSize: '12px',
                color: '#c8782a',
                cursor: 'pointer',
                fontWeight: 600,
              }}>
                {displayAvatar ? (tr ? 'Fotoğrafı değiştir' : 'Change photo') : (tr ? 'Fotoğraf yükle' : 'Upload photo')}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  style={{ display: 'none' }}
                />
              </label>
            </div>

            {/* Username */}
            <div style={{ marginBottom: '24px' }}>
              <label style={labelStyle}>{tr ? 'Kullanıcı adı' : 'Username'}</label>
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                required
                minLength={3}
                maxLength={30}
                placeholder="e.g. kerem_utd"
                style={inputStyle}
              />
              <div style={{ fontSize: '11px', color: '#525050', marginTop: '5px' }}>
                {tr ? 'Yalnızca harf, rakam ve alt çizgi' : 'Letters, numbers and underscores only'}
              </div>
            </div>

            {/* Favorite team */}
            <div style={{ marginBottom: '24px' }}>
              <label style={labelStyle}>{tr ? 'Favori takım' : 'Favorite team'} <span style={{ fontWeight: 400, textTransform: 'none', color: '#c8782a' }}>({tr ? 'gerekli' : 'required'})</span></label>
              <TeamPicker value={favoriteTeam} onChange={t => { setFavoriteTeam(t); if (t) track('favorite_team_selected') }} />
            </div>

            {/* Bio */}
            <div style={{ marginBottom: '24px' }}>
              <label style={labelStyle}>{tr ? 'Hakkında' : 'Bio'} <span style={{ fontWeight: 400, textTransform: 'none', color: '#525050' }}>({tr ? 'isteğe bağlı' : 'optional'})</span></label>
              <textarea
                value={bio}
                onChange={e => setBio(e.target.value)}
                maxLength={200}
                rows={3}
                placeholder={tr ? 'Kendinden ve futbol tutkundan bahset…' : 'Tell others about yourself…'}
                style={{
                  ...inputStyle,
                  resize: 'vertical',
                  lineHeight: 1.5,
                }}
              />
            </div>

            <button
              type="submit"
              disabled={loading || !favoriteTeam}
              style={{
                width: '100%',
                background: '#c8782a',
                color: '#fff',
                border: 'none',
                borderRadius: '4px',
                padding: '11px',
                fontSize: '14px',
                fontWeight: 600,
                cursor: loading || !favoriteTeam ? 'not-allowed' : 'pointer',
                opacity: loading || !favoriteTeam ? 0.7 : 1,
              }}
            >
              {loading ? (tr ? 'Kaydediliyor…' : 'Saving…') : (tr ? 'Devam et' : 'Continue')}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
