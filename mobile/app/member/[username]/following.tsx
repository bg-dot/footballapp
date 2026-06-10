import { useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { supabase } from '../../../lib/supabase'
import { Screen, Loading } from '../../../components/UI'
import UserListView, { UserRow } from '../../../components/UserList'

export default function FollowingScreen() {
  const { username } = useLocalSearchParams<{ username: string }>()
  const [users, setUsers] = useState<UserRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      if (!username) return
      const { data: user } = await supabase
        .from('users').select('id').eq('username', username).maybeSingle()
      if (user) {
        const { data } = await supabase
          .from('user_follows')
          .select('following:users!user_follows_following_id_fkey(id, username, avatar_url, bio)')
          .eq('follower_id', user.id)
          .order('created_at', { ascending: false })
        setUsers(((data ?? []) as any[]).map((r) => r.following).filter(Boolean))
      }
      setLoading(false)
    }
    load()
  }, [username])

  if (loading) return <Screen><Loading /></Screen>
  return (
    <Screen>
      <UserListView users={users} emptyText="Not following anyone yet." />
    </Screen>
  )
}
