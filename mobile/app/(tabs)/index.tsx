import { useCallback, useState } from 'react'
import { ScrollView, View, Text, RefreshControl, Pressable, StyleSheet } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { supabase, Match, MATCH_CARD_SELECT } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import MatchCard from '../../components/MatchCard'
import { Screen, SectionTitle, Loading, Empty } from '../../components/UI'
import { colors, radius, spacing } from '../../constants/theme'

export default function HomeScreen() {
  const { profile } = useAuth()
  const router = useRouter()
  const [live, setLive] = useState<Match[]>([])
  const [recent, setRecent] = useState<Match[]>([])
  const [upcoming, setUpcoming] = useState<Match[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  async function load() {
    const now = new Date().toISOString()
    const [liveRes, recentRes, upcomingRes] = await Promise.all([
      supabase
        .from('matches')
        .select(MATCH_CARD_SELECT)
        .in('status', ['live', 'halftime'])
        .order('kickoff_at', { ascending: false })
        .limit(10),
      supabase
        .from('matches')
        .select(MATCH_CARD_SELECT)
        .eq('status', 'finished')
        .order('kickoff_at', { ascending: false })
        .limit(8),
      supabase
        .from('matches')
        .select(MATCH_CARD_SELECT)
        .eq('status', 'scheduled')
        .gte('kickoff_at', now)
        .order('kickoff_at', { ascending: true })
        .limit(8),
    ])
    setLive((liveRes.data as unknown as Match[]) ?? [])
    setRecent((recentRes.data as unknown as Match[]) ?? [])
    setUpcoming((upcomingRes.data as unknown as Match[]) ?? [])
    setLoading(false)
  }

  useFocusEffect(
    useCallback(() => {
      load()
    }, [])
  )

  if (loading) return <Screen><Loading /></Screen>

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.orange}
            onRefresh={async () => {
              setRefreshing(true)
              await load()
              setRefreshing(false)
            }}
          />
        }
      >
        <View style={styles.hero}>
          <Text style={styles.heroTitle}>
            {profile ? `Welcome back, ${profile.username}.` : 'Track every match you watch.'}
          </Text>
          <Text style={styles.heroSub}>
            Log matches, rate them, and build your football diary.
          </Text>
          {!profile && (
            <Pressable style={styles.heroCta} onPress={() => router.push('/signup')}>
              <Text style={styles.heroCtaText}>Get started — it's free</Text>
            </Pressable>
          )}
        </View>

        <Pressable style={styles.feedLink} onPress={() => router.push('/feed')}>
          <Text style={styles.feedLinkText}>
            {profile ? 'See what your friends are watching' : 'Browse community activity'}
          </Text>
          <Text style={styles.feedLinkArrow}>→</Text>
        </Pressable>

        {live.length > 0 && (
          <>
            <SectionTitle>● Live now</SectionTitle>
            {live.map((m) => <MatchCard key={m.id} match={m} />)}
          </>
        )}

        <SectionTitle>Recent results</SectionTitle>
        {recent.length === 0 ? (
          <Empty text="No finished matches yet." />
        ) : (
          recent.map((m) => <MatchCard key={m.id} match={m} />)
        )}

        <SectionTitle>Upcoming</SectionTitle>
        {upcoming.length === 0 ? (
          <Empty text="No upcoming matches." />
        ) : (
          upcoming.map((m) => <MatchCard key={m.id} match={m} />)
        )}

        <Pressable style={styles.listsLink} onPress={() => router.push('/lists')}>
          <Text style={styles.listsLinkText}>Browse member lists →</Text>
        </Pressable>
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: 40 },
  hero: {
    backgroundColor: colors.cardAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.xl,
    marginBottom: spacing.sm,
  },
  heroTitle: { color: colors.text, fontSize: 22, fontWeight: '700', marginBottom: 6 },
  heroSub: { color: colors.textSub, fontSize: 14, lineHeight: 20 },
  heroCta: {
    backgroundColor: colors.orange,
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  heroCtaText: { color: '#1a1a1a', fontWeight: '700' },
  listsLink: { marginTop: spacing.xl, alignItems: 'center' },
  listsLinkText: { color: colors.orange, fontSize: 14, fontWeight: '600' },
  feedLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  feedLinkText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  feedLinkArrow: { color: colors.orange, fontSize: 16, fontWeight: '700' },
})
