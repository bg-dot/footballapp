import { useCallback, useState } from 'react'
import { ScrollView, View, Text, Pressable, StyleSheet } from 'react-native'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { supabase, Match, Profile, UserList, MATCH_CARD_SELECT } from '../../../lib/supabase'
import { useAuth } from '../../../lib/auth'
import MatchCard from '../../../components/MatchCard'
import Avatar from '../../../components/Avatar'
import { Screen, SectionTitle, Button, Loading, Empty } from '../../../components/UI'
import { formatDate } from '../../../lib/format'
import { colors, radius, spacing } from '../../../constants/theme'

export default function MemberScreen() {
  const { username } = useLocalSearchParams<{ username: string }>()
  const { session } = useAuth()
  const router = useRouter()

  const [member, setMember] = useState<Profile | null>(null)
  const [stats, setStats] = useState({ logs: 0, followers: 0, following: 0 })
  const [recentLogs, setRecentLogs] = useState<Match[]>([])
  const [lists, setLists] = useState<UserList[]>([])
  const [isFollowing, setIsFollowing] = useState(false)
  const [loading, setLoading] = useState(true)

  async function load() {
    if (!username) return
    const { data: user } = await supabase
      .from('users')
      .select('id, username, bio, avatar_url, created_at')
      .eq('username', username)
      .maybeSingle()
    if (!user) {
      setLoading(false)
      return
    }
    setMember(user as Profile)

    const [logsCount, followers, following, logs, publicLists, followRes] = await Promise.all([
      supabase.from('user_match_logs').select('id', { count: 'exact', head: true }).eq('user_id', user.id),
      supabase.from('user_follows').select('id', { count: 'exact', head: true }).eq('following_id', user.id),
      supabase.from('user_follows').select('id', { count: 'exact', head: true }).eq('follower_id', user.id),
      supabase.from('user_match_logs')
        .select(`watched_at, match:matches(${MATCH_CARD_SELECT})`)
        .eq('user_id', user.id).order('watched_at', { ascending: false }).limit(8),
      supabase.from('user_lists')
        .select('id, user_id, name, description, is_public, created_at')
        .eq('user_id', user.id).eq('is_public', true)
        .order('created_at', { ascending: false }).limit(6),
      session
        ? supabase.from('user_follows').select('id')
            .eq('follower_id', session.user.id).eq('following_id', user.id).maybeSingle()
        : Promise.resolve({ data: null }),
    ])
    setStats({
      logs: logsCount.count ?? 0,
      followers: followers.count ?? 0,
      following: following.count ?? 0,
    })
    setRecentLogs(((logs.data ?? []) as any[]).map((r) => r.match).filter(Boolean))
    setLists((publicLists.data as UserList[]) ?? [])
    setIsFollowing(!!(followRes as any).data)
    setLoading(false)
  }

  useFocusEffect(
    useCallback(() => {
      load()
    }, [username, session?.user.id])
  )

  async function toggleFollow() {
    if (!session) {
      router.push('/login')
      return
    }
    if (!member || member.id === session.user.id) return
    if (isFollowing) {
      await supabase.from('user_follows').delete()
        .eq('follower_id', session.user.id).eq('following_id', member.id)
      setIsFollowing(false)
      setStats((s) => ({ ...s, followers: Math.max(0, s.followers - 1) }))
    } else {
      await supabase.from('user_follows').insert({
        follower_id: session.user.id,
        following_id: member.id,
      })
      setIsFollowing(true)
      setStats((s) => ({ ...s, followers: s.followers + 1 }))
    }
  }

  if (loading) return <Screen><Loading /></Screen>
  if (!member) return <Screen><Empty text="Member not found." /></Screen>

  const isOwnProfile = session?.user.id === member.id

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Avatar url={member.avatar_url} username={member.username} size={64} />
          <View style={{ flex: 1 }}>
            <Text style={styles.username}>{member.username}</Text>
            {member.bio ? <Text style={styles.bio}>{member.bio}</Text> : null}
            <Text style={styles.joined}>Joined {formatDate(member.created_at)}</Text>
          </View>
        </View>

        {!isOwnProfile && (
          <View style={{ marginTop: spacing.md }}>
            <Button
              title={isFollowing ? 'Following ✓' : 'Follow'}
              variant={isFollowing ? 'secondary' : 'primary'}
              onPress={toggleFollow}
            />
          </View>
        )}

        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statNum}>{stats.logs}</Text>
            <Text style={styles.statLabel}>Matches</Text>
          </View>
          <Pressable style={styles.stat} onPress={() => router.push(`/member/${member.username}/followers`)}>
            <Text style={styles.statNum}>{stats.followers}</Text>
            <Text style={styles.statLabel}>Followers</Text>
          </Pressable>
          <Pressable style={styles.stat} onPress={() => router.push(`/member/${member.username}/following`)}>
            <Text style={styles.statNum}>{stats.following}</Text>
            <Text style={styles.statLabel}>Following</Text>
          </Pressable>
        </View>

        <SectionTitle>Recently logged</SectionTitle>
        {recentLogs.length === 0 ? (
          <Empty text="No logged matches yet." />
        ) : (
          recentLogs.map((m) => <MatchCard key={m.id} match={m} />)
        )}

        {lists.length > 0 && (
          <>
            <SectionTitle>Public lists</SectionTitle>
            {lists.map((l) => (
              <Pressable key={l.id} style={styles.listCard} onPress={() => router.push(`/lists/${l.id}`)}>
                <Text style={styles.listName}>{l.name}</Text>
                {l.description ? <Text style={styles.listDesc} numberOfLines={2}>{l.description}</Text> : null}
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: 40 },
  header: { flexDirection: 'row', gap: spacing.lg, alignItems: 'center' },
  username: { color: colors.text, fontSize: 20, fontWeight: '700' },
  bio: { color: colors.textSub, fontSize: 13, marginTop: 2 },
  joined: { color: colors.textFaint, fontSize: 12, marginTop: 4 },
  statsRow: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    marginTop: spacing.md,
  },
  stat: { flex: 1, alignItems: 'center', paddingVertical: spacing.md },
  statNum: { color: colors.text, fontSize: 18, fontWeight: '700' },
  statLabel: { color: colors.textSub, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5 },
  listCard: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  listName: { color: colors.text, fontSize: 15, fontWeight: '600' },
  listDesc: { color: colors.textSub, fontSize: 13, marginTop: 2 },
})
