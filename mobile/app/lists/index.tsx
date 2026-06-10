import { useCallback, useState } from 'react'
import { FlatList, View, Text, Pressable, StyleSheet } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { supabase, UserList } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { Screen, Button, Loading, Empty } from '../../components/UI'
import { formatDate } from '../../lib/format'
import { colors, radius, spacing } from '../../constants/theme'

export default function ListsScreen() {
  const router = useRouter()
  const { session } = useAuth()
  const [lists, setLists] = useState<UserList[]>([])
  const [loading, setLoading] = useState(true)

  useFocusEffect(
    useCallback(() => {
      supabase
        .from('user_lists')
        .select('id, user_id, name, description, is_public, created_at, user:users(username)')
        .eq('is_public', true)
        .order('created_at', { ascending: false })
        .limit(30)
        .then(({ data }) => {
          setLists((data as unknown as UserList[]) ?? [])
          setLoading(false)
        })
    }, [])
  )

  if (loading) return <Screen><Loading /></Screen>

  return (
    <Screen>
      <View style={styles.headerRow}>
        <Text style={styles.headerText}>Public lists from the community</Text>
        {session && (
          <Button title="New list" onPress={() => router.push('/lists/create')} />
        )}
      </View>
      <FlatList
        data={lists}
        keyExtractor={(l) => l.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Empty text="No public lists yet — create the first one." />}
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => router.push(`/lists/${item.id}`)}>
            <Text style={styles.name}>{item.name}</Text>
            {item.description ? (
              <Text style={styles.desc} numberOfLines={2}>{item.description}</Text>
            ) : null}
            <Text style={styles.meta}>
              by {item.user?.username ?? 'unknown'} · {formatDate(item.created_at)}
            </Text>
          </Pressable>
        )}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.lg,
    paddingBottom: spacing.sm,
    gap: spacing.md,
  },
  headerText: { color: colors.textSub, fontSize: 13, flex: 1 },
  list: { padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: 40 },
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  desc: { color: colors.textSub, fontSize: 13, marginTop: 4, lineHeight: 18 },
  meta: { color: colors.textFaint, fontSize: 11, marginTop: 6 },
})
