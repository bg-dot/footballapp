import { useState } from 'react'
import { View, Text, Switch, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native'
import { useRouter } from 'expo-router'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { Screen, Input, Button } from '../../components/UI'
import { colors, spacing } from '../../constants/theme'

export default function CreateListScreen() {
  const router = useRouter()
  const { session } = useAuth()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [isPublic, setIsPublic] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function create() {
    if (!session) {
      router.push('/login')
      return
    }
    const trimmed = name.trim()
    if (!trimmed) {
      setError('List name is required.')
      return
    }
    if (trimmed.length > 100) {
      setError('List name must be at most 100 characters.')
      return
    }
    setError(null)
    setLoading(true)
    const { data, error: insertError } = await supabase
      .from('user_lists')
      .insert({
        user_id: session.user.id,
        name: trimmed,
        description: description.trim() || null,
        is_public: isPublic,
      })
      .select('id')
      .single()
    setLoading(false)
    if (insertError || !data) {
      setError(insertError?.message ?? 'Could not create list.')
      return
    }
    router.replace(`/lists/${data.id}`)
  }

  return (
    <Screen>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
        <Input placeholder="List name" value={name} onChangeText={setName} maxLength={100} />
        <Input
          placeholder="Description (optional)"
          value={description}
          onChangeText={setDescription}
          maxLength={500}
          multiline
          style={{ minHeight: 90, textAlignVertical: 'top' }}
        />
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Public list</Text>
          <Switch
            value={isPublic}
            onValueChange={setIsPublic}
            trackColor={{ true: colors.orange, false: colors.borderLight }}
            thumbColor={colors.text}
          />
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
        <Button title="Create list" onPress={create} loading={loading} disabled={!name.trim()} />
      </KeyboardAvoidingView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  container: { padding: spacing.lg, gap: spacing.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchLabel: { color: colors.text, fontSize: 14 },
  error: { color: colors.red, fontSize: 13 },
})
