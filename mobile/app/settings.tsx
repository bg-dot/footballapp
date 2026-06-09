import { useEffect, useState } from 'react'
import { View, Text, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native'
import { useRouter } from 'expo-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import Avatar from '../components/Avatar'
import { Screen, Input, Button } from '../components/UI'
import { colors, spacing } from '../constants/theme'

const COOLDOWN_MS = 24 * 60 * 60 * 1000

export default function SettingsScreen() {
  const router = useRouter()
  const { session, profile, refreshProfile } = useAuth()
  const [username, setUsername] = useState('')
  const [bio, setBio] = useState('')
  const [usernameChangedAt, setUsernameChangedAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!session) {
      router.replace('/login')
      return
    }
    supabase
      .from('users')
      .select('username, bio, username_changed_at')
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setUsername(data.username ?? '')
          setBio(data.bio ?? '')
          setUsernameChangedAt(data.username_changed_at)
        }
      })
  }, [session?.user.id])

  const usernameCooldownLeft = usernameChangedAt
    ? Math.max(0, COOLDOWN_MS - (Date.now() - new Date(usernameChangedAt).getTime()))
    : 0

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
    const update: Record<string, unknown> = { bio: bio.trim() || null }
    if (usernameChanged) {
      update.username = name
      update.username_changed_at = new Date().toISOString()
    }
    const { error: updateError } = await supabase
      .from('users').update(update).eq('id', session.user.id)
    setLoading(false)
    if (updateError) {
      setError(updateError.message)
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
          <Avatar url={profile?.avatar_url} username={profile?.username} size={64} />
          <Text style={styles.avatarHint}>
            Avatar changes are managed on the website for now.
          </Text>
        </View>
        <Text style={styles.label}>Username</Text>
        <Input value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} />
        {usernameCooldownLeft > 0 && (
          <Text style={styles.hint}>
            Username was changed recently — next change available in {Math.ceil(usernameCooldownLeft / 3600000)}h.
          </Text>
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
})
