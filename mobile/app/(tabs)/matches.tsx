import { useEffect, useState } from 'react'
import { FlatList, ScrollView, View, StyleSheet } from 'react-native'
import { supabase, Match, Competition, MATCH_CARD_SELECT } from '../../lib/supabase'
import MatchCard from '../../components/MatchCard'
import { Screen, Chip, Loading, Empty } from '../../components/UI'
import { colors, spacing } from '../../constants/theme'

const PAGE_SIZE = 30
const STATUS_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'live', label: 'Live' },
  { key: 'finished', label: 'Finished' },
  { key: 'scheduled', label: 'Upcoming' },
]

export default function MatchesScreen() {
  const [matches, setMatches] = useState<Match[]>([])
  const [competitions, setCompetitions] = useState<Competition[]>([])
  const [status, setStatus] = useState('all')
  const [competitionId, setCompetitionId] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    supabase
      .from('competitions')
      .select('id, name, slug, country, logo_url')
      .order('name')
      .then(({ data }) => setCompetitions((data as Competition[]) ?? []))
  }, [])

  async function fetchPage(pageNum: number, statusFilter: string, compId: string | null) {
    let query = supabase
      .from('matches')
      .select(MATCH_CARD_SELECT)
      .order('kickoff_at', { ascending: statusFilter === 'scheduled' })
      .range(pageNum * PAGE_SIZE, pageNum * PAGE_SIZE + PAGE_SIZE - 1)

    if (statusFilter === 'live') query = query.in('status', ['live', 'halftime'])
    else if (statusFilter !== 'all') query = query.eq('status', statusFilter)
    if (statusFilter === 'scheduled') query = query.gte('kickoff_at', new Date().toISOString())

    if (compId) {
      const { data: seasons } = await supabase
        .from('seasons')
        .select('id')
        .eq('competition_id', compId)
      const seasonIds = (seasons ?? []).map((s) => s.id)
      if (seasonIds.length === 0) return []
      query = query.in('season_id', seasonIds)
    }

    const { data } = await query
    return (data as unknown as Match[]) ?? []
  }

  async function reload(statusFilter: string, compId: string | null) {
    setLoading(true)
    setPage(0)
    const rows = await fetchPage(0, statusFilter, compId)
    setMatches(rows)
    setHasMore(rows.length === PAGE_SIZE)
    setLoading(false)
  }

  useEffect(() => {
    reload(status, competitionId)
  }, [status, competitionId])

  async function loadMore() {
    if (loadingMore || !hasMore || loading) return
    setLoadingMore(true)
    const next = page + 1
    const rows = await fetchPage(next, status, competitionId)
    setMatches((prev) => [...prev, ...rows])
    setPage(next)
    setHasMore(rows.length === PAGE_SIZE)
    setLoadingMore(false)
  }

  return (
    <Screen>
      <View style={styles.filters}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {STATUS_FILTERS.map((f) => (
            <Chip key={f.key} label={f.label} active={status === f.key} onPress={() => setStatus(f.key)} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <Chip label="All leagues" active={!competitionId} onPress={() => setCompetitionId(null)} />
          {competitions.map((c) => (
            <Chip
              key={c.id}
              label={c.name}
              active={competitionId === c.id}
              onPress={() => setCompetitionId(competitionId === c.id ? null : c.id)}
            />
          ))}
        </ScrollView>
      </View>
      {loading ? (
        <Loading />
      ) : (
        <FlatList
          data={matches}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => <MatchCard match={item} />}
          contentContainerStyle={styles.list}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={<Empty text="No matches found for this filter." />}
          ListFooterComponent={loadingMore ? <Loading /> : null}
        />
      )}
    </Screen>
  )
}

const styles = StyleSheet.create({
  filters: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  chipRow: { paddingHorizontal: spacing.lg },
  list: { padding: spacing.lg, paddingBottom: 40 },
})
