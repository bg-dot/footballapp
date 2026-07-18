import { useState } from 'react'
import { Text, Pressable, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native'
import { useRouter } from 'expo-router'
import { supabase } from '../lib/supabase'
import { Screen, Input, Button } from '../components/UI'
import { colors, spacing } from '../constants/theme'

export default function SignupScreen() {
  const router = useRouter()
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function signUp() {
    setError(null)
    const name = username.trim()
    if (name.length < 3 || name.length > 30) {
      setError('Username must be 3-30 characters.')
      return
    }
    if (!/^[a-zA-Z0-9_]+$/.test(name)) {
      setError('Username can only contain letters, numbers and underscores.')
      return
    }
    if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,}/.test(password)) {
      setError('Password must be at least 6 characters and include uppercase, lowercase and a number.')
      return
    }
    setLoading(true)

    const { data: existing } = await supabase
      .from('users').select('id').ilike('username', name).maybeSingle()
    if (existing) {
      setLoading(false)
      setError('That username is taken.')
      return
    }

    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    })
    if (signUpError) {
      setLoading(false)
      setError(signUpError.message)
      return
    }

    // Same flow as the web signup page: create the profile row after auth signup
    if (data.user) {
      await supabase.from('users').insert({ id: data.user.id, username: name })
    }
    setLoading(false)

    if (!data.session) {
      setError('Check your inbox to confirm your email, then sign in.')
      return
    }
    router.back()
  }

  return (
    <Screen>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
        <Text style={styles.title}>Join 90X</Text>
        <Input
          placeholder="Username"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Input
          placeholder="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
        />
        <Input
          placeholder="Password (min 6 characters)"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
        />
        {error && <Text style={styles.error}>{error}</Text>}
        <Button
          title="Create account"
          onPress={signUp}
          loading={loading}
          disabled={!username || !email || !password}
        />
        <Pressable onPress={() => router.replace('/login')}>
          <Text style={styles.link}>
            Already have an account? <Text style={{ color: colors.orange }}>Sign in</Text>
          </Text>
        </Pressable>
      </KeyboardAvoidingView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.md },
  title: { color: colors.text, fontSize: 24, fontWeight: '700', marginBottom: spacing.sm },
  error: { color: colors.red, fontSize: 13 },
  link: { color: colors.textSub, fontSize: 13, textAlign: 'center', marginTop: spacing.sm },
})
