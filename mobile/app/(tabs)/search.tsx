import { useEffect, useRef, useState } from 'react'
import { FlatList, View, Text, StyleSheet } from 'react-native'
import { supabase, Match, MATCH_CARD_SELECT } from '../../lib/supabase'
import MatchCard from '../../components/MatchCard'
import { Screen, Input, Loading, Empty } from '../../components/UI'
import { colors, spacing } from '../../constants/theme'

// Replicates the web /api/search-matches logic: team name search,
// plus "Team A vs Team B" head-to-head mode.
async function searchMatches(q: string): Promise<Match[]> {
  const vsMatch = q.match(/^(.+?)\s+(?:vs\.?|v)\s+(.+)$/i)

  if (vsMatch) {
    const [, nameA, nameB] = vsMatch
    const [teamsA, teamsB] = await Promise.all([
      supabase.from('teams').select('id').ilike('name', `%${nameA.trim()}%`).limit(20),
      supabase.from('teams').select('id').ilike('name', `%${nameB.trim()}%`).limit(20),
    ])
    const idsA = (teamsA.data ?? []).map((t) => t.id)
    const idsB = (teamsB.data ?? []).map((t) => t.id)
    if (idsA.length === 0 || idsB.length === 0) return []

    const [homeAway, awayHome] = await Promise.all([
      supabase.from('matches').select(MATCH_CARD_SELECT)
        .in('home_team_id', idsA).in('away_team_id', idsB)
        .order('kickoff_at', { ascending: false }).limit(25),
      supabase.from('matches').select(MATCH_CARD_SELECT)
        .in('home_team_id', idsB).in('away_team_id', idsA)
        .order('kickoff_at', { ascending: false }).limit(25),
    ])
    const all = [
      ...((homeAway.data as unknown as Match[]) ?? []),
      ...((awayHome.data as unknown as Match[]) ?? []),
    ]
    return all.sort((a, b) => b.kickoff_at.localeCompare(a.kickoff_at)).slice(0, 40)
  }

  const { data: teams } = await supabase
    .from('teams').select('id').ilike('name', `%${q.trim()}%`).limit(20)
  const ids = (teams ?? []).map((t) => t.id)
  if (ids.length === 0) return []

  const idList = `(${ids.join(',')})`
  const { data } = await supabase
    .from('matches')
    .select(MATCH_CARD_SELECT)
    .or(`home_team_id.in.${idList},away_team_id.in.${idList}`)
    .order('kickoff_at', { ascending: false })
    .limit(40)
  return (data as unknown as Match[]) ?? []
}

export default function SearchScreen() {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Match[]>([])
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current)
    const q = query.trim()
    if (q.length < 2) {
      setResults([])
      setSearched(false)
      setLoading(false)
      return
    }
    setLoading(true)
    debounce.current = setTimeout(async () => {
      const rows = await searchMatches(q)
      setResults(rows)
      setSearched(true)
      setLoading(false)
    }, 350)
    return () => {
      if (debounce.current) clearTimeout(debounce.current)
    }
  }, [query])

  return (
    <Screen>
      <View style={styles.searchBox}>
        <Input
          placeholder='Search a team, or "Team A vs Team B"'
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Text style={styles.hint}>Tip: try "Galatasaray vs Fenerbahçe" for head-to-head</Text>
      </View>
      {loading ? (
        <Loading />
      ) : (
        <FlatList
          data={results}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => <MatchCard match={item} />}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            searched ? <Empty text="No matches found." /> : <Empty text="Search matches by team name." />
          }
        />
      )}
    </Screen>
  )
}

const styles = StyleSheet.create({
  searchBox: { padding: spacing.lg, paddingBottom: spacing.sm },
  hint: { color: colors.textFaint, fontSize: 11, marginTop: 6 },
  list: { padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: 40 },
})
