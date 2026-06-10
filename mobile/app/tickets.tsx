import { useCallback, useState } from 'react'
import { FlatList, View, Text, Pressable, StyleSheet } from 'react-native'
import { Image } from 'expo-image'
import { useFocusEffect, useRouter } from 'expo-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Screen, Loading, Empty } from '../components/UI'
import { formatDate } from '../lib/format'
import { colors, radius, spacing } from '../constants/theme'

type TicketRow = {
  matchId: string
  home: string
  away: string
  homeLogo: string | null
  awayLogo: string | null
  kickoffAt: string
  venue: string | null
  competition: string | null
}

export default function TicketsScreen() {
  const { session, profile } = useAuth()
  const router = useRouter()
  const [tickets, setTickets] = useState<TicketRow[]>([])
  const [loading, setLoading] = useState(true)

  useFocusEffect(
    useCallback(() => {
      if (!session) {
        router.replace('/login')
        return
      }
      supabase
        .from('user_match_logs')
        .select(`
          watched_at,
          match:matches(
            id, kickoff_at, venue,
            home_team:teams!matches_home_team_id_fkey(name, logo_url),
            away_team:teams!matches_away_team_id_fkey(name, logo_url),
            season:seasons(competition:competitions(name))
          )
        `)
        .eq('user_id', session.user.id)
        .eq('attended', true)
        .order('watched_at', { ascending: false })
        .limit(50)
        .then(({ data }) => {
          setTickets(((data ?? []) as any[])
            .filter((r) => r.match)
            .map((r) => ({
              matchId: r.match.id,
              home: r.match.home_team?.name ?? '—',
              away: r.match.away_team?.name ?? '—',
              homeLogo: r.match.home_team?.logo_url ?? null,
              awayLogo: r.match.away_team?.logo_url ?? null,
              kickoffAt: r.match.kickoff_at,
              venue: r.match.venue ?? null,
              competition: r.match.season?.competition?.name ?? null,
            })))
          setLoading(false)
        })
    }, [session?.user.id])
  )

  if (loading) return <Screen><Loading /></Screen>

  return (
    <Screen>
      <FlatList
        data={tickets}
        keyExtractor={(t) => t.matchId}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          tickets.length > 0 ? (
            <View>
              <View style={styles.passport}>
                {[
                  { value: tickets.length, label: 'matches live' },
                  { value: new Set(tickets.map((t) => t.venue).filter(Boolean)).size, label: 'stadiums' },
                  { value: new Set(tickets.map((t) => t.competition).filter(Boolean)).size, label: 'competitions' },
                  { value: tickets.filter((t) => new Date(t.kickoffAt).getFullYear() === new Date().getFullYear()).length, label: `in ${new Date().getFullYear()}` },
                ].map((s) => (
                  <View key={s.label} style={styles.passportItem}>
                    <Text style={styles.passportValue}>{s.value}</Text>
                    <Text style={styles.passportLabel}>{s.label}</Text>
                  </View>
                ))}
              </View>
              <Text style={styles.header}>
                {tickets.length} {tickets.length === 1 ? 'match' : 'matches'} watched at the stadium
              </Text>
            </View>
          ) : null
        }
        ListEmptyComponent={
          <Empty text={'No tickets yet. Open a match you saw live and tap "Watched it at the stadium" to add it here.'} />
        }
        renderItem={({ item }) => (
          <Pressable style={styles.ticket} onPress={() => router.push(`/match/${item.matchId}`)}>
            {/* stub edge */}
            <View style={styles.stub}>
              <Text style={styles.stubText}>90X</Text>
            </View>
            <View style={styles.body}>
              <Text style={styles.comp} numberOfLines={1}>
                {(item.competition ?? 'Matchday').toUpperCase()}
              </Text>
              <View style={styles.teamsRow}>
                {item.homeLogo ? (
                  <Image source={{ uri: item.homeLogo }} style={styles.logo} contentFit="contain" />
                ) : <View style={[styles.logo, styles.logoPh]} />}
                <Text style={styles.teams} numberOfLines={1}>
                  {item.home} vs {item.away}
                </Text>
                {item.awayLogo ? (
                  <Image source={{ uri: item.awayLogo }} style={styles.logo} contentFit="contain" />
                ) : <View style={[styles.logo, styles.logoPh]} />}
              </View>
              <Text style={styles.meta} numberOfLines={1}>
                @{profile?.username ?? 'you'} · {formatDate(item.kickoffAt)}{item.venue ? ` · ${item.venue}` : ''}
              </Text>
            </View>
            <Text style={styles.emoji}>🎟</Text>
          </Pressable>
        )}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  list: { padding: spacing.lg, paddingBottom: 40 },
  header: { color: colors.textSub, fontSize: 13, marginBottom: spacing.md },
  passport: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  passportItem: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  passportValue: { color: colors.text, fontSize: 18, fontWeight: '800' },
  passportLabel: { color: colors.textSub, fontSize: 9, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 2 },
  ticket: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f5f2ea',
    borderRadius: radius.md,
    marginBottom: spacing.sm,
    overflow: 'hidden',
  },
  stub: {
    width: 34,
    alignSelf: 'stretch',
    backgroundColor: '#101010',
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: '#8a8278',
    borderStyle: 'dashed',
  },
  stubText: { color: colors.orange, fontSize: 10, fontWeight: '800', transform: [{ rotate: '-90deg' }] },
  body: { flex: 1, padding: spacing.md, gap: 4 },
  comp: { color: '#8a8278', fontSize: 9, fontWeight: '700', letterSpacing: 1 },
  teamsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logo: { width: 22, height: 22 },
  logoPh: { backgroundColor: '#141414', borderRadius: 11 },
  teams: { color: '#141414', fontSize: 14, fontWeight: '800', flex: 1, textAlign: 'center' },
  meta: { color: '#8a8278', fontSize: 11, textAlign: 'center' },
  emoji: { fontSize: 18, paddingHorizontal: spacing.md },
})
