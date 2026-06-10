import { useCallback, useState } from 'react'
import { ScrollView, View, Text, Pressable, StyleSheet } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { supabase, Match, UserList, MATCH_CARD_SELECT } from '../../lib/supabase'
import { computeBadges, computeStreak, Badge, BadgeLog } from '../../lib/badges'
import { useAuth } from '../../lib/auth'
import MatchCard from '../../components/MatchCard'
import Avatar from '../../components/Avatar'
import { Screen, SectionTitle, Button, Loading, Empty } from '../../components/UI'
import { formatDate } from '../../lib/format'
import { colors, radius, spacing } from '../../constants/theme'

type Stats = { logs: number; followers: number; following: number }

export default function ProfileScreen() {
  const { session, profile, loading: authLoading } = useAuth()
  const router = useRouter()
  const [stats, setStats] = useState<Stats>({ logs: 0, followers: 0, following: 0 })
  const [recentLogs, setRecentLogs] = useState<Match[]>([])
  const [watchlist, setWatchlist] = useState<Match[]>([])
  const [lists, setLists] = useState<UserList[]>([])
  const [badges, setBadges] = useState<Badge[]>([])
  const [streak, setStreak] = useState(0)
  const [loading, setLoading] = useState(true)

  async function load(userId: string) {
    const [logsCount, followers, following, logs, wl, myLists, badgeLogs] = await Promise.all([
      supabase.from('user_match_logs').select('id', { count: 'exact', head: true }).eq('user_id', userId),
      supabase.from('user_follows').select('id', { count: 'exact', head: true }).eq('following_id', userId),
      supabase.from('user_follows').select('id', { count: 'exact', head: true }).eq('follower_id', userId),
      supabase.from('user_match_logs')
        .select(`watched_at, match:matches(${MATCH_CARD_SELECT})`)
        .eq('user_id', userId).order('watched_at', { ascending: false }).limit(6),
      supabase.from('user_match_watchlist')
        .select(`created_at, match:matches(${MATCH_CARD_SELECT})`)
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(6),
      supabase.from('user_lists')
        .select('id, user_id, name, description, is_public, created_at')
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(6),
      supabase.from('user_match_logs')
        .select('watched_at, match:matches(kickoff_at, season:seasons(competition:competitions(slug)))')
        .eq('user_id', userId).order('watched_at', { ascending: false }).limit(1000),
    ])
    setStats({
      logs: logsCount.count ?? 0,
      followers: followers.count ?? 0,
      following: following.count ?? 0,
    })
    setRecentLogs(((logs.data ?? []) as any[]).map((r) => r.match).filter(Boolean))
    setWatchlist(((wl.data ?? []) as any[]).map((r) => r.match).filter(Boolean))
    setLists((myLists.data as UserList[]) ?? [])
    const badgeData: BadgeLog[] = ((badgeLogs.data ?? []) as any[]).map((r) => ({
      watched_at: r.watched_at,
      kickoff_at: r.match?.kickoff_at ?? null,
      competition_slug: r.match?.season?.competition?.slug ?? null,
    }))
    setBadges(computeBadges(badgeData))
    setStreak(computeStreak(badgeData))
    setLoading(false)
  }

  useFocusEffect(
    useCallback(() => {
      if (session) load(session.user.id)
      else setLoading(false)
    }, [session?.user.id])
  )

  if (authLoading || (session && loading)) return <Screen><Loading /></Screen>

  if (!session) {
    return (
      <Screen>
        <View style={styles.signedOut}>
          <Text style={styles.signedOutTitle}>Your football diary</Text>
          <Text style={styles.signedOutSub}>
            Sign in to log matches, rate them, keep a watchlist and follow other fans.
          </Text>
          <Button title="Sign in" onPress={() => router.push('/login')} />
          <Button title="Create account" variant="secondary" onPress={() => router.push('/signup')} />
        </View>
      </Screen>
    )
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Avatar url={profile?.avatar_url} username={profile?.username} size={64} />
          <View style={{ flex: 1 }}>
            <Text style={styles.username}>{profile?.username ?? '...'}</Text>
            {profile?.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
            {profile?.created_at ? (
              <Text style={styles.joined}>Joined {formatDate(profile.created_at)}</Text>
            ) : null}
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statNum}>{stats.logs}</Text>
            <Text style={styles.statLabel}>Matches</Text>
          </View>
          <Pressable
            style={styles.stat}
            onPress={() => profile && router.push(`/member/${profile.username}/followers`)}
          >
            <Text style={styles.statNum}>{stats.followers}</Text>
            <Text style={styles.statLabel}>Followers</Text>
          </Pressable>
          <Pressable
            style={styles.stat}
            onPress={() => profile && router.push(`/member/${profile.username}/following`)}
          >
            <Text style={styles.statNum}>{stats.following}</Text>
            <Text style={styles.statLabel}>Following</Text>
          </Pressable>
        </View>

        {(badges.length > 0 || streak > 0) && (
          <View style={styles.badgesRow}>
            {streak > 0 && (
              <View style={[styles.badge, styles.streakBadge]}>
                <Text style={styles.streakText}>🔥 {streak} week streak</Text>
              </View>
            )}
            {badges.map((b) => (
              <View key={b.name} style={styles.badge}>
                <Text style={styles.badgeText}>{b.icon} {b.name}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.actionsRow}>
          <View style={{ flex: 1 }}>
            <Button title="🎟 Tickets" variant="secondary" onPress={() => router.push('/tickets')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Settings" variant="secondary" onPress={() => router.push('/settings')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              title="Sign out"
              variant="secondary"
              onPress={async () => {
                await supabase.auth.signOut()
              }}
            />
          </View>
        </View>

        <SectionTitle>Recently logged</SectionTitle>
        {recentLogs.length === 0 ? (
          <Empty text="No logged matches yet. Open a match and tap Log." />
        ) : (
          recentLogs.map((m) => <MatchCard key={m.id} match={m} />)
        )}

        <SectionTitle>Watchlist</SectionTitle>
        {watchlist.length === 0 ? (
          <Empty text="Your watchlist is empty." />
        ) : (
          watchlist.map((m) => <MatchCard key={m.id} match={m} />)
        )}

        <SectionTitle>My lists</SectionTitle>
        {lists.length === 0 ? (
          <Empty text="You haven't created any lists." />
        ) : (
          lists.map((l) => (
            <Pressable
              key={l.id}
              style={styles.listCard}
              onPress={() => router.push(`/lists/${l.id}`)}
            >
              <Text style={styles.listName}>{l.name}</Text>
              {l.description ? (
                <Text style={styles.listDesc} numberOfLines={2}>{l.description}</Text>
              ) : null}
              <Text style={styles.listMeta}>{l.is_public ? 'Public' : 'Private'}</Text>
            </Pressable>
          ))
        )}
        <View style={{ marginTop: spacing.md }}>
          <Button title="New list" onPress={() => router.push('/lists/create')} />
        </View>
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: 40 },
  signedOut: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.md },
  signedOutTitle: { color: colors.text, fontSize: 24, fontWeight: '700', textAlign: 'center' },
  signedOutSub: { color: colors.textSub, fontSize: 14, textAlign: 'center', marginBottom: spacing.md, lineHeight: 20 },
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
    marginTop: spacing.lg,
  },
  stat: { flex: 1, alignItems: 'center', paddingVertical: spacing.md },
  statNum: { color: colors.text, fontSize: 18, fontWeight: '700' },
  statLabel: { color: colors.textSub, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5 },
  actionsRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  badge: {
    backgroundColor: colors.cardAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  streakBadge: {
    backgroundColor: 'rgba(200,120,42,0.12)',
    borderColor: 'rgba(200,120,42,0.3)',
  },
  streakText: { color: colors.orangeHover, fontSize: 12, fontWeight: '700' },
  badgeText: { color: colors.textSub, fontSize: 12 },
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
  listMeta: { color: colors.textFaint, fontSize: 11, marginTop: 4 },
})
