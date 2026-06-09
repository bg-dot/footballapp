import { useEffect, useState } from 'react'
import { ScrollView, View, Text, StyleSheet } from 'react-native'
import { Image } from 'expo-image'
import { useLocalSearchParams, useNavigation } from 'expo-router'
import { supabase, Competition, Match, Standing, MATCH_CARD_SELECT } from '../../lib/supabase'
import MatchCard from '../../components/MatchCard'
import { Screen, SectionTitle, Loading, Empty } from '../../components/UI'
import { colors, radius, spacing } from '../../constants/theme'

export default function LeagueScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>()
  const navigation = useNavigation()
  const [league, setLeague] = useState<Competition | null>(null)
  const [standings, setStandings] = useState<Standing[]>([])
  const [fixtures, setFixtures] = useState<Match[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      if (!slug) return
      const { data: comp } = await supabase
        .from('competitions')
        .select('id, name, slug, country, logo_url')
        .eq('slug', slug)
        .maybeSingle()
      if (!comp) {
        setLoading(false)
        return
      }
      setLeague(comp as Competition)
      navigation.setOptions({ title: comp.name })

      // latest season for this competition
      const { data: seasons } = await supabase
        .from('seasons')
        .select('id, year')
        .eq('competition_id', comp.id)
        .order('year', { ascending: false })
        .limit(1)
      const season = seasons?.[0]
      if (!season) {
        setLoading(false)
        return
      }

      const [standingsRes, fixturesRes] = await Promise.all([
        supabase
          .from('standings')
          .select('position, played, won, drawn, lost, goal_difference, points, team:teams(id, name, logo_url)')
          .eq('season_id', season.id)
          .order('position'),
        supabase
          .from('matches')
          .select(MATCH_CARD_SELECT)
          .eq('season_id', season.id)
          .order('kickoff_at', { ascending: false })
          .limit(15),
      ])
      setStandings((standingsRes.data as unknown as Standing[]) ?? [])
      setFixtures((fixturesRes.data as unknown as Match[]) ?? [])
      setLoading(false)
    }
    load()
  }, [slug])

  if (loading) return <Screen><Loading /></Screen>
  if (!league) return <Screen><Empty text="League not found." /></Screen>

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          {league.logo_url ? (
            <Image source={{ uri: league.logo_url }} style={styles.logo} contentFit="contain" />
          ) : null}
          <View>
            <Text style={styles.name}>{league.name}</Text>
            {league.country && <Text style={styles.country}>{league.country}</Text>}
          </View>
        </View>

        {standings.length > 0 && (
          <>
            <SectionTitle>Standings</SectionTitle>
            <View style={styles.table}>
              <View style={[styles.row, styles.headRow]}>
                <Text style={[styles.cell, styles.posCell, styles.headCell]}>#</Text>
                <Text style={[styles.cell, styles.teamCell, styles.headCell]}>Team</Text>
                <Text style={[styles.cell, styles.numCell, styles.headCell]}>MP</Text>
                <Text style={[styles.cell, styles.numCell, styles.headCell]}>W</Text>
                <Text style={[styles.cell, styles.numCell, styles.headCell]}>D</Text>
                <Text style={[styles.cell, styles.numCell, styles.headCell]}>L</Text>
                <Text style={[styles.cell, styles.numCell, styles.headCell]}>GD</Text>
                <Text style={[styles.cell, styles.numCell, styles.headCell, { color: colors.text }]}>Pts</Text>
              </View>
              {standings.map((s) => (
                <View key={s.position} style={styles.row}>
                  <Text style={[styles.cell, styles.posCell]}>{s.position}</Text>
                  <View style={[styles.teamCell, styles.teamCellInner]}>
                    {s.team?.logo_url ? (
                      <Image source={{ uri: s.team.logo_url }} style={styles.teamLogo} contentFit="contain" />
                    ) : <View style={styles.teamLogo} />}
                    <Text style={styles.teamName} numberOfLines={1}>{s.team?.name}</Text>
                  </View>
                  <Text style={[styles.cell, styles.numCell]}>{s.played}</Text>
                  <Text style={[styles.cell, styles.numCell]}>{s.won}</Text>
                  <Text style={[styles.cell, styles.numCell]}>{s.drawn}</Text>
                  <Text style={[styles.cell, styles.numCell]}>{s.lost}</Text>
                  <Text style={[styles.cell, styles.numCell]}>{s.goal_difference}</Text>
                  <Text style={[styles.cell, styles.numCell, styles.points]}>{s.points}</Text>
                </View>
              ))}
            </View>
          </>
        )}

        <SectionTitle>Latest matches</SectionTitle>
        {fixtures.length === 0 ? (
          <Empty text="No matches for this season yet." />
        ) : (
          fixtures.map((m) => <MatchCard key={m.id} match={m} />)
        )}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  logo: { width: 44, height: 44 },
  name: { color: colors.text, fontSize: 20, fontWeight: '700' },
  country: { color: colors.textSub, fontSize: 13 },
  table: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headRow: { backgroundColor: colors.cardAlt },
  cell: { color: colors.text, fontSize: 12 },
  headCell: { color: colors.textSub, fontSize: 10, textTransform: 'uppercase' },
  posCell: { width: 22, color: colors.textSub },
  teamCell: { flex: 1 },
  teamCellInner: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  teamLogo: { width: 16, height: 16 },
  teamName: { color: colors.text, fontSize: 12, flex: 1 },
  numCell: { width: 26, textAlign: 'center', color: colors.textSub },
  points: { color: colors.text, fontWeight: '700' },
})
