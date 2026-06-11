import { useEffect, useState } from 'react'
import { View, Text, Pressable, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native'
import { useRouter } from 'expo-router'
import * as ImagePicker from 'expo-image-picker'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import Avatar from '../components/Avatar'
import { Screen, Input, Button } from '../components/UI'
import { colors, spacing } from '../constants/theme'

const COOLDOWN_MS = 24 * 60 * 60 * 1000
const AVATAR_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export default function SettingsScreen() {
  const router = useRouter()
  const { session, profile, refreshProfile } = useAuth()
  const [username, setUsername] = useState('')
  const [bio, setBio] = useState('')
  const [usernameChangedAt, setUsernameChangedAt] = useState<string | null>(null)
  const [avatarChangedAt, setAvatarChangedAt] = useState<string | null>(null)
  const [favTeam, setFavTeam] = useState<{ id: string; name: string } | null>(null)
  const [teamQuery, setTeamQuery] = useState('')
  const [teamResults, setTeamResults] = useState<{ id: string; name: string }[]>([])
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [loading, setLoading] = useState(false)
  const [avatarUploading, setAvatarUploading] = useState(false)

  useEffect(() => {
    if (!session) {
      router.replace('/login')
      return
    }
    async function loadSettings(userId: string) {
      let { data } = await supabase
        .from('users')
        .select('username, bio, username_changed_at, avatar_changed_at, favorite_team:teams(id, name)')
        .eq('id', userId)
        .maybeSingle()
      if (!data) {
        // favorite_team_id column may not exist yet (migration not run)
        const fallback = await supabase
          .from('users')
          .select('username, bio, username_changed_at, avatar_changed_at')
          .eq('id', userId)
          .maybeSingle()
        data = fallback.data as any
      }
      const row = data as any
      if (row) {
        setUsername(row.username ?? '')
        setBio(row.bio ?? '')
        setUsernameChangedAt(row.username_changed_at)
        setAvatarChangedAt(row.avatar_changed_at)
        if (row.favorite_team) setFavTeam(row.favorite_team)
      }
    }
    loadSettings(session.user.id)
  }, [session?.user.id])

  useEffect(() => {
    const q = teamQuery.trim()
    if (q.length < 2) {
      setTeamResults([])
      return
    }
    const timer = setTimeout(async () => {
      const { data } = await supabase
        .from('teams')
        .select('id, name')
        .ilike('name', `%${q}%`)
        .order('name')
        .limit(6)
      setTeamResults((data as { id: string; name: string }[]) ?? [])
    }, 300)
    return () => clearTimeout(timer)
  }, [teamQuery])

  const usernameCooldownLeft = usernameChangedAt
    ? Math.max(0, COOLDOWN_MS - (Date.now() - new Date(usernameChangedAt).getTime()))
    : 0
  const avatarCooldownLeft = avatarChangedAt
    ? Math.max(0, COOLDOWN_MS - (Date.now() - new Date(avatarChangedAt).getTime()))
    : 0

  // Uploads to the user's own folder in the avatars bucket — allowed by the
  // storage policies in scripts/migrate-social.sql
  async function changeAvatar() {
    if (!session) return
    setError(null)
    setSaved(false)
    if (avatarCooldownLeft > 0) {
      setError(`Profile photo can be changed again in ${Math.ceil(avatarCooldownLeft / 3600000)}h.`)
      return
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    })
    if (result.canceled || !result.assets[0]) return

    const asset = result.assets[0]
    const mime = asset.mimeType && AVATAR_EXT[asset.mimeType] ? asset.mimeType : 'image/jpeg'
    const ext = AVATAR_EXT[mime]
    if (asset.fileSize && asset.fileSize > 2 * 1024 * 1024) {
      setError('Image must be smaller than 2MB.')
      return
    }

    setAvatarUploading(true)
    try {
      const response = await fetch(asset.uri)
      const blob = await response.arrayBuffer()
      const path = `${session.user.id}/avatar.${ext}`

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, blob, { contentType: mime, upsert: true })
      if (uploadError) throw uploadError

      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(path)
      const url = `${publicUrl}?t=${Date.now()}`
      const now = new Date().toISOString()
      const { error: updateError } = await supabase
        .from('users')
        .update({ avatar_url: url, avatar_changed_at: now })
        .eq('id', session.user.id)
      if (updateError) throw updateError

      setAvatarChangedAt(now)
      await refreshProfile()
      setSaved(true)
    } catch {
      // never surface raw storage/db errors to the user
      setError("We couldn't upload your photo right now. Please try again.")
    }
    setAvatarUploading(false)
  }

  // Removing your photo always works (it's not an upload), so a failed
  // upload never leaves you stuck with a broken avatar
  async function removeAvatar() {
    if (!session) return
    setError(null)
    setSaved(false)
    const { error: updateError } = await supabase
      .from('users')
      .update({ avatar_url: null })
      .eq('id', session.user.id)
    if (updateError) {
      setError("We couldn't update your avatar. Please try again.")
      return
    }
    await refreshProfile()
    setSaved(true)
  }

  async function save() {
    if (!session) return
    setError(null)
    setSaved(false)
    const name = username.trim()
    const usernameChanged = name !== profile?.username

    if (usernameChanged) {
      if (name.length < 2 || name.length > 30 || !/^[a-zA-Z0-9_]+$/.test(name)) {
        setError('Username must be 2-30 characters (letters, numbers, underscores).')
        return
      }
      if (usernameCooldownLeft > 0) {
        const hours = Math.ceil(usernameCooldownLeft / 3600000)
        setError(`You can change your username again in ${hours}h.`)
        return
      }
      const { data: taken } = await supabase
        .from('users').select('id').ilike('username', name)
        .neq('id', session.user.id).maybeSingle()
      if (taken) {
        setError('That username is taken.')
        return
      }
    }
    if (bio.length > 200) {
      setError('Bio must be at most 200 characters.')
      return
    }

    setLoading(true)
    const update: Record<string, unknown> = {
      bio: bio.trim() || null,
      favorite_team_id: favTeam?.id ?? null,
    }
    if (usernameChanged) {
      update.username = name
      update.username_changed_at = new Date().toISOString()
    }
    const { error: updateError } = await supabase
      .from('users').update(update).eq('id', session.user.id)
    setLoading(false)
    if (updateError) {
      setError("We couldn't save your changes. Please try again.")
      return
    }
    if (usernameChanged) setUsernameChangedAt(new Date().toISOString())
    await refreshProfile()
    setSaved(true)
  }

  return (
    <Screen>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
        <View style={styles.avatarRow}>
          <Pressable onPress={changeAvatar} disabled={avatarUploading}>
            <Avatar url={profile?.avatar_url} username={profile?.username} size={64} />
          </Pressable>
          <View style={{ flex: 1, gap: 6 }}>
            <Button
              title={avatarUploading ? 'Uploading…' : 'Change photo'}
              variant="secondary"
              onPress={changeAvatar}
              loading={avatarUploading}
            />
            {profile?.avatar_url ? (
              <Pressable onPress={removeAvatar} hitSlop={6}>
                <Text style={styles.removePhoto}>Remove photo</Text>
              </Pressable>
            ) : null}
            {avatarCooldownLeft > 0 && (
              <Text style={styles.hint}>
                Photo can be changed again in {Math.ceil(avatarCooldownLeft / 3600000)}h.
              </Text>
            )}
          </View>
        </View>
        <Text style={styles.label}>Username</Text>
        <Input value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} />
        {usernameCooldownLeft > 0 && (
          <Text style={styles.hint}>
            Username was changed recently — next change available in {Math.ceil(usernameCooldownLeft / 3600000)}h.
          </Text>
        )}
        <Text style={styles.label}>Favorite team</Text>
        {favTeam ? (
          <View style={styles.teamRow}>
            <Text style={styles.teamName}>{favTeam.name}</Text>
            <Pressable onPress={() => { setFavTeam(null); setTeamQuery('') }} hitSlop={8}>
              <Text style={styles.teamChange}>Change</Text>
            </Pressable>
          </View>
        ) : (
          <View>
            <Input
              placeholder="Search for your team"
              value={teamQuery}
              onChangeText={setTeamQuery}
              autoCorrect={false}
            />
            {teamResults.map((t) => (
              <Pressable
                key={t.id}
                style={styles.teamResult}
                onPress={() => { setFavTeam(t); setTeamResults([]); setTeamQuery('') }}
              >
                <Text style={styles.teamResultText}>{t.name}</Text>
              </Pressable>
            ))}
          </View>
        )}

        <Text style={styles.label}>Bio</Text>
        <Input
          value={bio}
          onChangeText={setBio}
          maxLength={200}
          multiline
          style={{ minHeight: 80, textAlignVertical: 'top' }}
          placeholder="Tell other fans about yourself"
        />
        {error && <Text style={styles.error}>{error}</Text>}
        {saved && <Text style={styles.saved}>Profile saved.</Text>}
        <Button title="Save changes" onPress={save} loading={loading} />
      </KeyboardAvoidingView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  container: { padding: spacing.lg, gap: spacing.sm },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginBottom: spacing.md },
  avatarHint: { color: colors.textFaint, fontSize: 12, flex: 1 },
  label: { color: colors.textSub, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: spacing.sm },
  hint: { color: colors.textFaint, fontSize: 12 },
  error: { color: colors.red, fontSize: 13 },
  saved: { color: colors.green, fontSize: 13 },
  teamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  teamName: { color: colors.text, fontSize: 14, fontWeight: '600' },
  teamChange: { color: colors.orange, fontSize: 12, fontWeight: '600' },
  teamResult: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderTopWidth: 0,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  teamResultText: { color: colors.text, fontSize: 13 },
  removePhoto: { color: colors.textSub, fontSize: 12 },
})
