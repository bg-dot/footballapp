'use client'

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from './LocaleLink'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'
import {
  decryptMessage,
  encryptMessage,
  getOrCreateDeviceKey,
  saveDeviceKey,
  type DeviceKeyRecord,
} from '@/lib/message-crypto'
import { useLocale } from '@/lib/i18n/client'

type Profile = { id: string; username: string; avatar_url: string | null }
type Device = { id: string; user_id: string; public_key_jwk: JsonWebKey; fingerprint: string }
type MessageRow = {
  id: string
  sender_id: string
  recipient_id: string
  sender_device_id: string
  recipient_device_id: string
  ciphertext: string
  iv: string
  created_at: string
  expires_at: string
  sender: Profile | null
  recipient: Profile | null
}
type VisibleMessage = MessageRow & { plaintext: string; locked: boolean }

const copy = {
  en: {
    title: 'Messages',
    subtitle: 'Encrypted between registered browser devices and unavailable after 24 hours.',
    search: 'Find a member',
    searchAction: 'Search',
    empty: 'Choose a conversation or find someone to message.',
    noMessages: 'No messages here yet. Say hello.',
    placeholder: 'Write an encrypted message…',
    send: 'Send',
    sending: 'Encrypting…',
    secure: 'Encrypted for this browser and the recipient’s active browser',
    expiry: 'Messages become unreadable after 24 hours; encrypted data is deleted within 5 minutes.',
    key: 'Device fingerprints',
    unavailable: 'This member must open Messages once before you can write to them.',
    locked: 'Encrypted on another one of your devices',
    failed: 'The secure message could not be opened.',
    searchEmpty: 'No members found.',
    browserWarning: 'This browser does not support the encryption required for messages.',
    notAllowed: 'Messages are available after this member follows you.',
    rateLimited: 'Too many messages. Please wait before sending another.',
  },
  tr: {
    title: 'Mesajlar',
    subtitle: 'Kayıtlı tarayıcı cihazları arasında şifrelenir ve 24 saat sonra erişilemez olur.',
    search: 'Üye ara',
    searchAction: 'Ara',
    empty: 'Bir konuşma seç veya mesaj göndermek için bir üye bul.',
    noMessages: 'Henüz mesaj yok. İlk mesajı sen gönder.',
    placeholder: 'Şifreli bir mesaj yaz…',
    send: 'Gönder',
    sending: 'Şifreleniyor…',
    secure: 'Bu tarayıcı ile alıcının etkin tarayıcısı arasında şifreli',
    expiry: 'Mesajlar 24 saat sonra erişilemez olur; şifreli veri en geç 5 dakika içinde silinir.',
    key: 'Cihaz parmak izleri',
    unavailable: 'Mesaj gönderebilmen için bu üyenin Mesajlar sayfasını bir kez açması gerekiyor.',
    locked: 'Diğer cihazlarından birinde şifrelendi',
    failed: 'Güvenli mesaj açılamadı.',
    searchEmpty: 'Üye bulunamadı.',
    browserWarning: 'Bu tarayıcı mesajlar için gereken şifrelemeyi desteklemiyor.',
    notAllowed: 'Bu üyeye mesaj gönderebilmen için önce seni takip etmesi gerekir.',
    rateLimited: 'Çok fazla mesaj gönderdin. Lütfen biraz bekle.',
  },
} as const

function avatar(profile: Profile, size = 38) {
  if (profile.avatar_url) {
    return <img src={profile.avatar_url} alt="" width={size} height={size} style={{ borderRadius: '50%', objectFit: 'cover' }} />
  }
  return (
    <span style={{
      width: size, height: size, borderRadius: '50%', display: 'grid', placeItems: 'center',
      background: '#28343e', color: '#d9e4ec', fontWeight: 700, flexShrink: 0,
    }}>
      {profile.username.slice(0, 1).toUpperCase()}
    </span>
  )
}

function shortTime(value: string, locale: 'en' | 'tr') {
  return new Intl.DateTimeFormat(locale === 'tr' ? 'tr-TR' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export default function MessagesClient() {
  const locale = useLocale() === 'tr' ? 'tr' : 'en'
  const t = copy[locale]
  const searchParams = useSearchParams()
  const initialUsername = searchParams.get('to')
  const [supabase] = useState(createSupabaseBrowserClient)
  const [userId, setUserId] = useState<string | null>(null)
  const [deviceKey, setDeviceKey] = useState<DeviceKeyRecord | null>(null)
  const [messages, setMessages] = useState<VisibleMessage[]>([])
  const [profiles, setProfiles] = useState<Map<string, Profile>>(new Map())
  const [active, setActive] = useState<Profile | null>(null)
  const [query, setQuery] = useState(initialUsername ?? '')
  const [results, setResults] = useState<Profile[]>([])
  const [searched, setSearched] = useState(false)
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false)
  const [cryptoError, setCryptoError] = useState<string | null>(null)
  const [recipientDevice, setRecipientDevice] = useState<Device | null>(null)

  const loadMessages = useCallback(async (me: string, keyRecord: DeviceKeyRecord) => {
    const { data, error } = await supabase
      .from('direct_messages')
      .select(`
        id, sender_id, recipient_id, sender_device_id, recipient_device_id,
        ciphertext, iv, created_at, expires_at,
        sender:users!direct_messages_sender_id_fkey(id, username, avatar_url),
        recipient:users!direct_messages_recipient_id_fkey(id, username, avatar_url)
      `)
      .or(`sender_id.eq.${me},recipient_id.eq.${me}`)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(200)

    if (error) {
      setCryptoError(error.message)
      return
    }

    // Fetch the newest bounded window, then restore chronological display.
    // Ascending + limit would pin a long conversation to its oldest 200 rows.
    const rows = ((data ?? []) as unknown as MessageRow[]).reverse()
    const deviceIds = [...new Set(rows.flatMap(row => [row.sender_device_id, row.recipient_device_id]))]
    const { data: deviceRows } = deviceIds.length
      ? await supabase.from('message_devices').select('id,user_id,public_key_jwk,fingerprint').in('id', deviceIds)
      : { data: [] }
    const devices = new Map(((deviceRows ?? []) as Device[]).map(device => [device.id, device]))
    const nextProfiles = new Map<string, Profile>()

    const visible = await Promise.all(rows.map(async row => {
      if (row.sender) nextProfiles.set(row.sender.id, row.sender)
      if (row.recipient) nextProfiles.set(row.recipient.id, row.recipient)
      const ownDeviceId = row.sender_id === me ? row.sender_device_id : row.recipient_device_id
      const otherDeviceId = row.sender_id === me ? row.recipient_device_id : row.sender_device_id
      if (ownDeviceId !== keyRecord.id) {
        return { ...row, plaintext: t.locked, locked: true }
      }
      const otherDevice = devices.get(otherDeviceId)
      if (!otherDevice) return { ...row, plaintext: t.failed, locked: true }
      try {
        const plaintext = await decryptMessage(
          row.ciphertext,
          row.iv,
          row.id,
          keyRecord.privateKey,
          otherDevice.public_key_jwk
        )
        return { ...row, plaintext, locked: false }
      } catch {
        return { ...row, plaintext: t.failed, locked: true }
      }
    }))

    setProfiles(previous => {
      const merged = new Map(previous)
      nextProfiles.forEach((profile, id) => merged.set(id, profile))
      return merged
    })
    setMessages(visible)
  }, [supabase, t.failed, t.locked])

  useEffect(() => {
    let cancelled = false
    async function boot() {
      if (!window.crypto?.subtle || !window.indexedDB) {
        setCryptoError(t.browserWarning)
        return
      }
      const { data: { user } } = await supabase.auth.getUser()
      if (!user || cancelled) return
      setUserId(user.id)

      try {
        let record = await getOrCreateDeviceKey()
        const { data: existing } = await supabase
          .from('message_devices')
          .select('id')
          .eq('user_id', user.id)
          .eq('fingerprint', record.fingerprint)
          .maybeSingle()

        if (existing?.id && existing.id !== record.id) {
          record = { ...record, id: existing.id }
          await saveDeviceKey(record)
        } else if (!existing) {
          const { error } = await supabase.from('message_devices').insert({
            id: record.id,
            user_id: user.id,
            public_key_jwk: record.publicKeyJwk,
            fingerprint: record.fingerprint,
            device_name: navigator.userAgent.includes('Mobile')
              ? (locale === 'tr' ? 'Mobil tarayıcı' : 'Mobile browser')
              : (locale === 'tr' ? 'Web tarayıcısı' : 'Web browser'),
          })
          if (error) throw error
        }

        await supabase
          .from('message_devices')
          .update({ last_seen_at: new Date().toISOString() })
          .eq('id', record.id)

        if (cancelled) return
        setDeviceKey(record)
        await loadMessages(user.id, record)
        setReady(true)
      } catch (error) {
        setCryptoError(error instanceof Error ? error.message : t.failed)
      }
    }
    boot()
    return () => { cancelled = true }
  }, [loadMessages, locale, supabase, t.browserWarning, t.failed])

  useEffect(() => {
    if (!userId || !deviceKey) return

    let reloadTimer: number | null = null
    const scheduleReload = () => {
      if (reloadTimer !== null) window.clearTimeout(reloadTimer)
      reloadTimer = window.setTimeout(() => {
        void loadMessages(userId, deviceKey)
      }, 120)
    }
    const sentChannel = supabase
      .channel(`secure-messages-sent-${userId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'direct_messages',
        filter: `sender_id=eq.${userId}`,
      }, scheduleReload)
      .subscribe()
    const receivedChannel = supabase
      .channel(`secure-messages-received-${userId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'direct_messages',
        filter: `recipient_id=eq.${userId}`,
      }, scheduleReload)
      .subscribe()
    const expiryTimer = window.setInterval(() => {
      setMessages(current => current.filter(message => new Date(message.expires_at).getTime() > Date.now()))
    }, 30_000)
    return () => {
      if (reloadTimer !== null) window.clearTimeout(reloadTimer)
      window.clearInterval(expiryTimer)
      void supabase.removeChannel(sentChannel)
      void supabase.removeChannel(receivedChannel)
    }
  }, [deviceKey, loadMessages, supabase, userId])

  useEffect(() => {
    if (!initialUsername || !userId) return
    supabase
      .from('users')
      .select('id,username,avatar_url')
      .eq('username', initialUsername)
      .neq('id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (data) setActive(data as Profile)
      })
  }, [initialUsername, supabase, userId])

  useEffect(() => {
    if (!active) {
      setRecipientDevice(null)
      return
    }
    supabase
      .from('message_devices')
      .select('id,user_id,public_key_jwk,fingerprint')
      .eq('user_id', active.id)
      .order('last_seen_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setRecipientDevice((data as Device | null) ?? null))
  }, [active, supabase])

  const conversations = useMemo(() => {
    if (!userId) return [] as Profile[]
    const ids: string[] = []
    for (const message of [...messages].reverse()) {
      const other = message.sender_id === userId ? message.recipient_id : message.sender_id
      if (!ids.includes(other)) ids.push(other)
    }
    if (active && !ids.includes(active.id)) ids.unshift(active.id)
    return ids.map(id => profiles.get(id) ?? (active?.id === id ? active : null)).filter((p): p is Profile => !!p)
  }, [active, messages, profiles, userId])

  const activeMessages = active && userId
    ? messages.filter(message =>
        (message.sender_id === userId && message.recipient_id === active.id) ||
        (message.sender_id === active.id && message.recipient_id === userId)
      )
    : []

  async function searchMembers(event: FormEvent) {
    event.preventDefault()
    if (!query.trim() || !userId) return
    const { data } = await supabase
      .from('users')
      .select('id,username,avatar_url')
      .ilike('username', `%${query.trim()}%`)
      .neq('id', userId)
      .eq('is_test', false)
      .limit(8)
    setResults((data ?? []) as Profile[])
    setSearched(true)
  }

  function choose(profile: Profile) {
    setActive(profile)
    setProfiles(previous => new Map(previous).set(profile.id, profile))
    setResults([])
    setSearched(false)
  }

  async function send(event: FormEvent) {
    event.preventDefault()
    const text = body.trim()
    if (!text || !userId || !deviceKey || !active || !recipientDevice || busy) return
    setBusy(true)
    setCryptoError(null)
    try {
      const id = crypto.randomUUID()
      const encrypted = await encryptMessage(
        text,
        id,
        deviceKey.privateKey,
        recipientDevice.public_key_jwk
      )
      const response = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          recipientId: active.id,
          senderDeviceId: deviceKey.id,
          recipientDeviceId: recipientDevice.id,
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
        }),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => ({ code: 'message_not_allowed' }))
        const rateLimited = response.status === 429 || result.code === 'rate_limited'
        throw new Error(rateLimited ? t.rateLimited : t.notAllowed)
      }
      setBody('')
      await loadMessages(userId, deviceKey)
    } catch (error) {
      setCryptoError(error instanceof Error ? error.message : t.failed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="messages-shell container">
      <header className="messages-heading">
        <div>
          <h1 className="font-display">{t.title}</h1>
          <p>{t.subtitle}</p>
        </div>
        {deviceKey && recipientDevice && active && (
          <div className="messages-safety" title={t.key}>
            <span aria-hidden="true">◆</span>
            <span>{deviceKey.fingerprint} ↔ {recipientDevice.fingerprint}</span>
          </div>
        )}
      </header>

      {cryptoError && <div className="messages-error" role="alert">{cryptoError}</div>}

      <div className="messages-layout">
        <aside className="messages-sidebar">
          <form onSubmit={searchMembers} className="messages-search">
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder={t.search}
              aria-label={t.search}
            />
            <button type="submit">{t.searchAction}</button>
          </form>

          {(results.length > 0 || searched) && (
            <div className="messages-results">
              {results.length === 0 ? <p>{t.searchEmpty}</p> : results.map(profile => (
                <button type="button" key={profile.id} onClick={() => choose(profile)}>
                  {avatar(profile, 34)}
                  <span>@{profile.username}</span>
                </button>
              ))}
            </div>
          )}

          <div className="messages-conversations">
            {conversations.map(profile => {
              const latest = [...messages].reverse().find(message =>
                message.sender_id === profile.id || message.recipient_id === profile.id
              )
              return (
                <button
                  type="button"
                  key={profile.id}
                  onClick={() => choose(profile)}
                  className={active?.id === profile.id ? 'is-active' : ''}
                >
                  {avatar(profile)}
                  <span>
                    <strong>@{profile.username}</strong>
                    {latest && <small>{latest.plaintext}</small>}
                  </span>
                </button>
              )
            })}
          </div>
        </aside>

        <section className="messages-thread">
          {!active ? (
            <div className="messages-empty">
              <span aria-hidden="true">◇</span>
              <p>{ready ? t.empty : '…'}</p>
            </div>
          ) : (
            <>
              <div className="messages-thread-head">
                <Link href={`/members/${active.username}`}>
                  {avatar(active, 34)}
                  <strong>@{active.username}</strong>
                </Link>
                <span>{t.secure}</span>
              </div>

              <div className="messages-list" aria-live="polite">
                {activeMessages.length === 0 && <p className="messages-no-messages">{t.noMessages}</p>}
                {activeMessages.map(message => {
                  const mine = message.sender_id === userId
                  return (
                    <div key={message.id} className={mine ? 'message-bubble mine' : 'message-bubble'}>
                      <p>{message.plaintext}</p>
                      <time>{shortTime(message.created_at, locale)}</time>
                    </div>
                  )
                })}
              </div>

              <div className="messages-expiry">
                <span aria-hidden="true">⌛</span> {t.expiry}
              </div>

              {recipientDevice ? (
                <form onSubmit={send} className="messages-compose">
                  <textarea
                    value={body}
                    onChange={event => setBody(event.target.value)}
                    placeholder={t.placeholder}
                    maxLength={1000}
                    rows={2}
                  />
                  <button type="submit" disabled={!body.trim() || busy}>
                    {busy ? t.sending : t.send}
                  </button>
                </form>
              ) : (
                <div className="messages-unavailable">{t.unavailable}</div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  )
}
