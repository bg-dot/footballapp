import { useCallback, useState } from 'react'
import { View, Text, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useFocusEffect, useRouter } from 'expo-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { colors } from '../constants/theme'

// Header bell with unread badge; tapping opens the notifications screen
export default function NotificationBell() {
  const { session } = useAuth()
  const router = useRouter()
  const [unread, setUnread] = useState(0)

  useFocusEffect(
    useCallback(() => {
      if (!session) {
        setUnread(0)
        return
      }
      let active = true
      supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', session.user.id)
        .eq('read', false)
        .then(({ count, error }) => {
          if (active && !error) setUnread(count ?? 0)
        })
      return () => {
        active = false
      }
    }, [session?.user.id])
  )

  if (!session) return null

  return (
    <Pressable
      onPress={() => router.push('/notifications')}
      hitSlop={8}
      style={styles.wrap}
    >
      <Ionicons name="notifications-outline" size={22} color={colors.text} />
      {unread > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
        </View>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  wrap: { marginRight: 16 },
  badge: {
    position: 'absolute',
    top: -4,
    right: -6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: { color: '#1a1a1a', fontSize: 9, fontWeight: '800' },
})
