import { useCallback, useState } from 'react'
import { FlatList, View, Text, Pressable, StyleSheet } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import Avatar from '../components/Avatar'
import { Screen, Chip, Loading, Empty } from '../components/UI'
import { timeAgo } from '../lib/format'
import { colors, radius, spacing } from '../constants/theme'

type FeedItem = {
  key: string
  type: 'logged' | 'rated' | 'commented'
  at: string
  user: { username: string; avatar_url: string | null }
  match: {
    id: string
    home: string
    away: string
    home_score: number | null
    away_score: number | null
  } | null
  rating?: number
  body?: string
  likes?: number
}

const FEED_MATCH_SELECT = `
  id, home_score, away_score,
  home_team:teams!matches_home_team_id_fkey(name),
  away_team:teams!matches_away_team_id_fkey(name)
`

function toFeedMatch(m: any): FeedItem['match'] {
  if (!m) return null
  return {
    id: m.id,
    home: m.home_team?.name ?? '—',
    away: m.away_team?.name ?? '—',
    home_score: m.home_score,
    away_score: m.away_score,
  }
}

async function loadFollowing(userId: string): Promise<FeedItem[]> {
  const { data: follows } = await supabase
    .from('user_follows')
    .select('following_id')
    .eq('follower_id', userId)
  const ids = (follows ?? []).map((r) => r.following_id)
  if (ids.length === 0) return []

  const [logs, ratings, comments] = await Promise.all([
    supabase.from('user_match_logs')
      .select(`watched_at, user:users(username, avatar_url), match:matches(${FEED_MATCH_SELECT})`)
      .in('user_id', ids).order('watched_at', { ascending: false }).limit(20),
    supabase.from('user_match_ratings')
      .select(`rating, created_at, user:users(username, avatar_url), match:matches(${FEED_MATCH_SELECT})`)
      .in('user_id', ids).order('created_at', { ascending: false }).limit(20),
    supabase.from('comments')
      .select(`id, body, created_at, likes_count, user:users(username, avatar_url), match:matches(${FEED_MATCH_SELECT})`)
      .in('user_id', ids).is('parent_id', null)
      .order('created_at', { ascending: false }).limit(20),
  ])

  const items: FeedItem[] = []
  for (const r of (logs.data ?? []) as any[]) {
    if (!r.user) continue
    items.push({
      key: `log-${r.user.username}-${r.match?.id}-${r.watched_at}`,
      type: 'logged', at: r.watched_at, user: r.user, match: toFeedMatch(r.match),
    })
  }
  for (const r of (ratings.data ?? []) as any[]) {
    if (!r.user) continue
    items.push({
      key: `rate-${r.user.username}-${r.match?.id}-${r.created_at}`,
      type: 'rated', at: r.created_at, user: r.user, match: toFeedMatch(r.match),
      rating: Math.round(r.rating / 2),
    })
  }
  for (const r of (comments.data ?? []) as any[]) {
    if (!r.user) continue
    items.push({
      key: `comment-${r.id}`,
      type: 'commented', at: r.created_at, user: r.user, match: toFeedMatch(r.match),
      body: r.body, likes: r.likes_count,
    })
  }
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30)
}

async function loadDiscover(userId: string | null): Promise<FeedItem[]> {
  let exclude = new Set<string>()
  if (userId) {
    const { data: follows } = await supabase
      .from('user_follows')
      .select('following_id')
      .eq('follower_id', userId)
    exclude = new Set([userId, ...(follows ?? []).map((r) => r.following_id)])
  }

  // Recent window, most-liked voices you don't follow first
  const { data } = await supabase
    .from('comments')
    .select(`id, body, created_at, likes_count, user_id, user:users(username, avatar_url), match:matches(${FEED_MATCH_SELECT})`)
    .is('parent_id', null)
    .order('created_at', { ascending: false })
    .limit(60)

  return ((data ?? []) as any[])
    .filter((r) => r.user && !exclude.has(r.user_id))
    .sort((a, b) => (b.likes_count - a.likes_count) || b.created_at.localeCompare(a.created_at))
    .slice(0, 30)
    .map((r) => ({
      key: `comment-${r.id}`,
      type: 'commented' as const, at: r.created_at, user: r.user,
      match: toFeedMatch(r.match), body: r.body, likes: r.likes_count,
    }))
}

function matchLabel(match: FeedItem['match']): string {
  if (!match) return 'a match'
  if (match.home_score !== null && match.away_score !== null) {
    return `${match.home} ${match.home_score}–${match.away_score} ${match.away}`
  }
  return `${match.home} vs ${match.away}`
}

export default function FeedScreen() {
  const { session } = useAuth()
  const router = useRouter()
  const [tab, setTab] = useState<'following' | 'discover'>(session ? 'following' : 'discover')
  const [items, setItems] = useState<FeedItem[]>([])
  const [loading, setLoading] = useState(true)

  useFocusEffect(
    useCallback(() => {
      let active = true
      setLoading(true)
      const promise = tab === 'following' && session
        ? loadFollowing(session.user.id)
        : loadDiscover(session?.user.id ?? null)
      promise.then((rows) => {
        if (!active) return
        setItems(rows)
        setLoading(false)
      })
      return () => {
        active = false
      }
    }, [tab, session?.user.id])
  )

  const verb = (t: FeedItem['type']) =>
    t === 'logged' ? 'watched' : t === 'rated' ? 'rated' : 'reviewed'

  return (
    <Screen>
      <View style={styles.tabs}>
        <Chip label="Following" active={tab === 'following'} onPress={() => setTab('following')} />
        <Chip label="Discover" active={tab === 'discover'} onPress={() => setTab('discover')} />
      </View>
      {loading ? (
        <Loading />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.key}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            tab === 'following' ? (
              <Empty
                text={
                  session
                    ? 'Nothing here yet — find people to follow in the Discover tab.'
                    : 'Sign in to follow people and see their activity here.'
                }
              />
            ) : (
              <Empty text="No reviews yet — be the first to write one." />
            )
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Pressable onPress={() => router.push(`/member/${item.user.username}`)}>
                  <Avatar url={item.user.avatar_url} username={item.user.username} size={32} />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Text style={styles.headline}>
                    <Text
                      style={styles.username}
                      onPress={() => router.push(`/member/${item.user.username}`)}
                    >
                      {item.user.username}
                    </Text>
                    <Text style={styles.verb}> {verb(item.type)} </Text>
                    <Text
                      style={styles.matchName}
                      onPress={() => item.match && router.push(`/match/${item.match.id}`)}
                    >
                      {matchLabel(item.match)}
                    </Text>
                    {item.type === 'rated' && item.rating !== undefined && (
                      <Text style={styles.stars}>
                        {' '}{'★'.repeat(item.rating)}{'☆'.repeat(5 - item.rating)}
                      </Text>
                    )}
                  </Text>
                </View>
                <Text style={styles.time}>{timeAgo(item.at)}</Text>
              </View>
              {item.body ? (
                <Pressable onPress={() => item.match && router.push(`/match/${item.match.id}`)}>
                  <Text style={styles.body} numberOfLines={4}>{item.body}</Text>
                  <Text style={styles.likes}>♥ {item.likes ?? 0}</Text>
                </Pressable>
              ) : null}
            </View>
          )}
        />
      )}
    </Screen>
  )
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    padding: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  list: { padding: spacing.lg, paddingBottom: 40 },
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: 6,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headline: { fontSize: 13, lineHeight: 18 },
  username: { color: '#c8946a', fontWeight: '600' },
  verb: { color: colors.textSub },
  matchName: { color: colors.text, fontWeight: '500' },
  stars: { color: colors.gold },
  time: { color: colors.textFaint, fontSize: 11 },
  body: { color: colors.text, fontSize: 14, lineHeight: 20, marginLeft: 40 },
  likes: { color: colors.textFaint, fontSize: 12, marginLeft: 40, marginTop: 4 },
})
