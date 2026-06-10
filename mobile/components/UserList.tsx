import { FlatList, View, Text, Pressable, StyleSheet } from 'react-native'
import { useRouter } from 'expo-router'
import Avatar from './Avatar'
import { Empty } from './UI'
import { colors, radius, spacing } from '../constants/theme'

export type UserRow = {
  id: string
  username: string
  avatar_url: string | null
  bio?: string | null
}

export default function UserListView({ users, emptyText }: { users: UserRow[]; emptyText: string }) {
  const router = useRouter()
  return (
    <FlatList
      data={users}
      keyExtractor={(u) => u.id}
      contentContainerStyle={styles.list}
      ListEmptyComponent={<Empty text={emptyText} />}
      renderItem={({ item }) => (
        <Pressable style={styles.card} onPress={() => router.push(`/member/${item.username}`)}>
          <Avatar url={item.avatar_url} username={item.username} size={44} />
          <View style={{ flex: 1 }}>
            <Text style={styles.username}>{item.username}</Text>
            {item.bio ? <Text style={styles.bio} numberOfLines={1}>{item.bio}</Text> : null}
          </View>
        </Pressable>
      )}
    />
  )
}

const styles = StyleSheet.create({
  list: { padding: spacing.lg, paddingBottom: 40 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  username: { color: colors.text, fontSize: 15, fontWeight: '600' },
  bio: { color: colors.textSub, fontSize: 12, marginTop: 2 },
})
