import { useCallback, useState } from 'react'
import { FlatList, View, Text, Pressable, StyleSheet } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import Avatar from '../components/Avatar'
import { Screen, Loading, Empty } from '../components/UI'
import { timeAgo } from '../lib/format'
import { colors, radius, spacing } from '../constants/theme'

type Notification = {
  id: string
  type: 'follow' | 'reply' | 'comment_like'
  match_id: string | null
  read: boolean
  created_at: string
  actor: { username: string; avatar_url: string | null } | null
}

function label(type: Notification['type']): string {
  switch (type) {
    case 'follow': return 'started following you'
    case 'reply': return 'replied to your comment'
    case 'comment_like': return 'liked your comment'
  }
}

export default function NotificationsScreen() {
  const { session } = useAuth()
  const router = useRouter()
  const [items, setItems] = useState<Notification[]>([])
  const [loading, setLoading] = useState(true)

  useFocusEffect(
    useCallback(() => {
      if (!session) {
        router.replace('/login')
        return
      }
      let active = true
      supabase
        .from('notifications')
        .select('id, type, match_id, read, created_at, actor:users!notifications_actor_id_fkey(username, avatar_url)')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false })
        .limit(30)
        .then(async ({ data, error }) => {
          if (!active) return
          if (!error) {
            setItems((data as unknown as Notification[]) ?? [])
            // mark everything read once viewed
            await supabase
              .from('notifications')
              .update({ read: true })
              .eq('user_id', session.user.id)
              .eq('read', false)
          }
          setLoading(false)
        })
      return () => {
        active = false
      }
    }, [session?.user.id])
  )

  if (loading) return <Screen><Loading /></Screen>

  return (
    <Screen>
      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Empty text="Nothing yet. When someone follows you or replies to your comments, it shows up here." />
        }
        renderItem={({ item }) => (
          <Pressable
            style={[styles.row, !item.read && styles.rowUnread]}
            onPress={() => {
              if (item.type === 'follow' && item.actor) {
                router.push(`/member/${item.actor.username}`)
              } else if (item.match_id) {
                router.push(`/match/${item.match_id}`)
              }
            }}
          >
            <Avatar url={item.actor?.avatar_url} username={item.actor?.username} size={36} />
            <Text style={styles.text}>
              <Text style={styles.actor}>{item.actor?.username ?? 'Someone'}</Text>
              {' '}{label(item.type)}
            </Text>
            <Text style={styles.time}>{timeAgo(item.created_at)}</Text>
          </Pressable>
        )}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  list: { padding: spacing.lg, paddingBottom: 40 },
  row: {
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
  rowUnread: { backgroundColor: 'rgba(200,120,42,0.07)', borderColor: 'rgba(200,120,42,0.25)' },
  text: { flex: 1, color: colors.text, fontSize: 13, lineHeight: 18 },
  actor: { color: '#c8946a', fontWeight: '700' },
  time: { color: colors.textFaint, fontSize: 11 },
})
