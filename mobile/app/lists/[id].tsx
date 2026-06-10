import { useCallback, useState } from 'react'
import { ScrollView, View, Text, Pressable, StyleSheet } from 'react-native'
import { useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router'
import { supabase, Match, UserList, MATCH_CARD_SELECT } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import MatchCard from '../../components/MatchCard'
import { Screen, Loading, Empty } from '../../components/UI'
import { formatDate } from '../../lib/format'
import { colors, spacing } from '../../constants/theme'

type ListMatch = { id: string; note: string | null; match: Match | null }

export default function ListDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { session } = useAuth()
  const navigation = useNavigation()
  const [list, setList] = useState<UserList | null>(null)
  const [entries, setEntries] = useState<ListMatch[]>([])
  const [likeCount, setLikeCount] = useState(0)
  const [liked, setLiked] = useState(false)
  const [loading, setLoading] = useState(true)

  async function load() {
    if (!id) return
    const [listRes, entriesRes, likesRes, myLikeRes] = await Promise.all([
      supabase
        .from('user_lists')
        .select('id, user_id, name, description, is_public, created_at, user:users(username)')
        .eq('id', id)
        .maybeSingle(),
      supabase
        .from('user_list_matches')
        .select(`id, note, match:matches(${MATCH_CARD_SELECT})`)
        .eq('list_id', id)
        .order('added_at', { ascending: false }),
      supabase.from('list_likes').select('id', { count: 'exact', head: true }).eq('list_id', id),
      session
        ? supabase.from('list_likes').select('id')
            .eq('list_id', id).eq('user_id', session.user.id).maybeSingle()
        : Promise.resolve({ data: null }),
    ])
    const listData = listRes.data as unknown as UserList | null
    setList(listData)
    if (listData) navigation.setOptions({ title: listData.name })
    setEntries((entriesRes.data as unknown as ListMatch[]) ?? [])
    setLikeCount(likesRes.count ?? 0)
    setLiked(!!(myLikeRes as { data: unknown }).data)
    setLoading(false)
  }

  async function toggleListLike() {
    if (!session || !id) return
    if (liked) {
      setLiked(false)
      setLikeCount((c) => Math.max(0, c - 1))
      await supabase.from('list_likes').delete()
        .eq('list_id', id).eq('user_id', session.user.id)
    } else {
      setLiked(true)
      setLikeCount((c) => c + 1)
      await supabase.from('list_likes').insert({ list_id: id, user_id: session.user.id })
    }
  }

  useFocusEffect(
    useCallback(() => {
      load()
    }, [id])
  )

  async function removeEntry(entryId: string) {
    await supabase.from('user_list_matches').delete().eq('id', entryId)
    setEntries((prev) => prev.filter((e) => e.id !== entryId))
  }

  if (loading) return <Screen><Loading /></Screen>
  if (!list) return <Screen><Empty text="List not found." /></Screen>

  const isOwner = session?.user.id === list.user_id

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.name}>{list.name}</Text>
        {list.description ? <Text style={styles.desc}>{list.description}</Text> : null}
        <Text style={styles.meta}>
          by {list.user?.username ?? 'unknown'} · {list.is_public ? 'Public' : 'Private'} · {formatDate(list.created_at)} · {entries.length} {entries.length === 1 ? 'match' : 'matches'}
        </Text>

        <Pressable
          style={[styles.likeBtn, liked && styles.likeBtnActive]}
          onPress={toggleListLike}
        >
          <Text style={[styles.likeBtnText, liked && { color: colors.red }]}>
            {liked ? '♥' : '♡'} {likeCount}
          </Text>
        </Pressable>

        <View style={{ marginTop: spacing.lg }}>
          {entries.length === 0 ? (
            <Empty text={isOwner ? 'Empty list. Find a match via Search and add it from the match page.' : 'This list is empty.'} />
          ) : (
            entries.map((e) =>
              e.match ? (
                <View key={e.id}>
                  <MatchCard match={e.match} />
                  {e.note ? <Text style={styles.note}>“{e.note}”</Text> : null}
                  {isOwner && (
                    <Pressable onPress={() => removeEntry(e.id)} style={styles.remove}>
                      <Text style={styles.removeText}>Remove from list</Text>
                    </Pressable>
                  )}
                </View>
              ) : null
            )
          )}
        </View>
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: 40 },
  name: { color: colors.text, fontSize: 22, fontWeight: '700' },
  desc: { color: colors.textSub, fontSize: 14, marginTop: 6, lineHeight: 20 },
  meta: { color: colors.textFaint, fontSize: 12, marginTop: 8 },
  note: { color: colors.textSub, fontSize: 13, fontStyle: 'italic', marginTop: -4, marginBottom: spacing.sm },
  remove: { alignSelf: 'flex-end', marginTop: -4, marginBottom: spacing.md },
  removeText: { color: colors.red, fontSize: 12 },
  likeBtn: {
    alignSelf: 'flex-start',
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
    backgroundColor: colors.card,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  likeBtnActive: {
    borderColor: 'rgba(220,60,90,0.35)',
    backgroundColor: 'rgba(220,60,90,0.1)',
  },
  likeBtnText: { color: colors.textSub, fontSize: 13, fontWeight: '600' },
})
