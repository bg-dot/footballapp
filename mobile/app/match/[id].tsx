import { useCallback, useState } from 'react'
import {
  ScrollView,
  View,
  Text,
  Pressable,
  Modal,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native'
import { Image } from 'expo-image'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { supabase, Match, Comment, Prediction, UserList, MATCH_CARD_SELECT } from '../../lib/supabase'
import { matchBlurb } from '../../lib/match-blurb'
import { useAuth } from '../../lib/auth'
import Stars from '../../components/Stars'
import Avatar from '../../components/Avatar'
import { Screen, SectionTitle, Input, Button, Loading } from '../../components/UI'
import { formatKickoff, statusLabel, timeAgo } from '../../lib/format'
import { colors, radius, spacing } from '../../constants/theme'

type MatchDetail = Match & { venue: string | null }

export default function MatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { session } = useAuth()
  const router = useRouter()

  const [match, setMatch] = useState<MatchDetail | null>(null)
  const [avgRating, setAvgRating] = useState<number | null>(null)
  const [totalRatings, setTotalRatings] = useState(0)
  const [watchers, setWatchers] = useState(0)
  const [likes, setLikes] = useState(0)
  const [prediction, setPrediction] = useState<Prediction | null>(null)
  const [comments, setComments] = useState<Comment[]>([])
  const [loading, setLoading] = useState(true)

  // current user's interaction state
  const [logged, setLogged] = useState(false)
  const [liked, setLiked] = useState(false)
  const [watchlisted, setWatchlisted] = useState(false)
  const [myStars, setMyStars] = useState(0)
  const [commentBody, setCommentBody] = useState('')
  const [posting, setPosting] = useState(false)
  const [listPickerOpen, setListPickerOpen] = useState(false)
  const [myLists, setMyLists] = useState<UserList[]>([])
  const [addedListIds, setAddedListIds] = useState<Set<string>>(new Set())

  async function load() {
    if (!id) return
    const [matchRes, ratingRes, watchRes, likesRes, predRes, commentsRes] = await Promise.all([
      supabase.from('matches').select(`${MATCH_CARD_SELECT}, venue`).eq('id', id).maybeSingle(),
      supabase.from('match_rating_summary').select('avg_rating, total_ratings').eq('match_id', id).maybeSingle(),
      supabase.from('match_watch_summary').select('total_watchers').eq('match_id', id).maybeSingle(),
      supabase.from('user_match_likes').select('id', { count: 'exact', head: true }).eq('match_id', id),
      supabase.from('match_predictions').select('home_win_prob, draw_prob, away_win_prob, model_accuracy').eq('match_id', id).maybeSingle(),
      supabase.from('comments')
        .select('id, body, created_at, likes_count, user:users(id, username, avatar_url)')
        .eq('match_id', id).is('parent_id', null)
        .order('created_at', { ascending: false }).limit(20),
    ])
    setMatch((matchRes.data as unknown as MatchDetail) ?? null)
    setAvgRating(ratingRes.data?.avg_rating ?? null)
    setTotalRatings(ratingRes.data?.total_ratings ?? 0)
    setWatchers(watchRes.data?.total_watchers ?? 0)
    setLikes(likesRes.count ?? 0)
    setPrediction((predRes.data as Prediction) ?? null)
    setComments((commentsRes.data as unknown as Comment[]) ?? [])

    if (session) {
      const uid = session.user.id
      const [logRes, likeRes, wlRes, myRatingRes] = await Promise.all([
        supabase.from('user_match_logs').select('id').eq('user_id', uid).eq('match_id', id).maybeSingle(),
        supabase.from('user_match_likes').select('id').eq('user_id', uid).eq('match_id', id).maybeSingle(),
        supabase.from('user_match_watchlist').select('id').eq('user_id', uid).eq('match_id', id).maybeSingle(),
        supabase.from('user_match_ratings').select('rating').eq('user_id', uid).eq('match_id', id).maybeSingle(),
      ])
      setLogged(!!logRes.data)
      setLiked(!!likeRes.data)
      setWatchlisted(!!wlRes.data)
      setMyStars(myRatingRes.data ? Math.round(myRatingRes.data.rating) / 2 : 0)
    }
    setLoading(false)
  }

  useFocusEffect(
    useCallback(() => {
      load()
    }, [id, session?.user.id])
  )

  function requireAuth(): boolean {
    if (!session) {
      router.push('/login')
      return false
    }
    return true
  }

  // Toggles mirror the web API routes, written directly through RLS
  async function toggleLog() {
    if (!requireAuth() || !id) return
    const uid = session!.user.id
    if (logged) {
      await supabase.from('user_match_logs').delete().eq('user_id', uid).eq('match_id', id)
      setLogged(false)
      setWatchers((w) => Math.max(0, w - 1))
    } else {
      await supabase.from('user_match_logs').insert({ user_id: uid, match_id: id })
      setLogged(true)
      setWatchers((w) => w + 1)
    }
  }

  async function toggleLike() {
    if (!requireAuth() || !id) return
    const uid = session!.user.id
    if (liked) {
      await supabase.from('user_match_likes').delete().eq('user_id', uid).eq('match_id', id)
      setLiked(false)
      setLikes((n) => Math.max(0, n - 1))
    } else {
      await supabase.from('user_match_likes').insert({ user_id: uid, match_id: id })
      setLiked(true)
      setLikes((n) => n + 1)
    }
  }

  async function toggleWatchlist() {
    if (!requireAuth() || !id) return
    const uid = session!.user.id
    if (watchlisted) {
      await supabase.from('user_match_watchlist').delete().eq('user_id', uid).eq('match_id', id)
      setWatchlisted(false)
    } else {
      await supabase.from('user_match_watchlist').insert({ user_id: uid, match_id: id })
      setWatchlisted(true)
    }
  }

  async function rate(stars: number) {
    if (!requireAuth() || !id) return
    const uid = session!.user.id
    if (stars === myStars) {
      // tapping the same star clears the rating, like on the web
      await supabase.from('user_match_ratings').delete().eq('user_id', uid).eq('match_id', id)
      setMyStars(0)
    } else {
      await supabase.from('user_match_ratings').upsert(
        { user_id: uid, match_id: id, rating: stars * 2 },
        { onConflict: 'user_id,match_id' }
      )
      setMyStars(stars)
    }
  }

  async function openListPicker() {
    if (!requireAuth() || !id) return
    const uid = session!.user.id
    const { data: lists } = await supabase.from('user_lists')
      .select('id, user_id, name, description, is_public, created_at')
      .eq('user_id', uid).order('created_at', { ascending: false })
    const mine = (lists as UserList[]) ?? []
    setMyLists(mine)
    if (mine.length > 0) {
      const { data: added } = await supabase.from('user_list_matches')
        .select('list_id').eq('match_id', id)
        .in('list_id', mine.map((l) => l.id))
      setAddedListIds(new Set(((added ?? []) as { list_id: string }[]).map((r) => r.list_id)))
    } else {
      setAddedListIds(new Set())
    }
    setListPickerOpen(true)
  }

  async function toggleInList(listId: string) {
    if (!id) return
    if (addedListIds.has(listId)) {
      await supabase.from('user_list_matches').delete()
        .eq('list_id', listId).eq('match_id', id)
      setAddedListIds((prev) => {
        const next = new Set(prev)
        next.delete(listId)
        return next
      })
    } else {
      await supabase.from('user_list_matches').upsert(
        { list_id: listId, match_id: id },
        { onConflict: 'list_id,match_id' }
      )
      setAddedListIds((prev) => new Set(prev).add(listId))
    }
  }

  async function postComment() {
    if (!requireAuth() || !id) return
    const body = commentBody.trim()
    if (!body) return
    setPosting(true)
    // likes_count is omitted: the DB default (0) applies and the column is
    // write-protected for client roles
    const { data } = await supabase
      .from('comments')
      .insert({ user_id: session!.user.id, match_id: id, body })
      .select('id, body, created_at, likes_count, user:users(id, username, avatar_url)')
      .single()
    setPosting(false)
    if (data) {
      setComments((prev) => [data as unknown as Comment, ...prev])
      setCommentBody('')
    }
  }

  if (loading) return <Screen><Loading /></Screen>
  if (!match) return <Screen><View style={styles.center}><Text style={{ color: colors.textSub }}>Match not found.</Text></View></Screen>

  const isLive = match.status === 'live' || match.status === 'halftime'
  const hasScore = match.home_score !== null && match.away_score !== null
  const competition = match.season?.competition

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content}>
          {/* Score header */}
          <View style={styles.scoreCard}>
            <Text style={styles.compName}>
              {competition?.name}{match.season?.year ? ` · ${match.season.year}` : ''}{match.round ? ` · ${match.round}` : ''}
            </Text>
            <View style={styles.scoreRow}>
              <View style={styles.scoreTeam}>
                {match.home_team?.logo_url ? (
                  <Image source={{ uri: match.home_team.logo_url }} style={styles.bigLogo} contentFit="contain" />
                ) : <View style={[styles.bigLogo, styles.logoPh]} />}
                <Text style={styles.scoreTeamName} numberOfLines={2}>{match.home_team?.name}</Text>
              </View>
              <View style={styles.scoreCenter}>
                {hasScore ? (
                  <Text style={styles.bigScore}>{match.home_score} – {match.away_score}</Text>
                ) : (
                  <Text style={styles.vs}>vs</Text>
                )}
                <Text style={[styles.statusTag, isLive && { color: colors.red, fontWeight: '700' }]}>
                  {isLive ? statusLabel(match.status) : match.status === 'finished' ? 'Full time' : formatKickoff(match.kickoff_at)}
                </Text>
              </View>
              <View style={styles.scoreTeam}>
                {match.away_team?.logo_url ? (
                  <Image source={{ uri: match.away_team.logo_url }} style={styles.bigLogo} contentFit="contain" />
                ) : <View style={[styles.bigLogo, styles.logoPh]} />}
                <Text style={styles.scoreTeamName} numberOfLines={2}>{match.away_team?.name}</Text>
              </View>
            </View>
            {match.venue ? <Text style={styles.venue}>{match.venue}</Text> : null}
            <Text style={styles.blurb}>{matchBlurb(match, prediction)}</Text>
          </View>

          {/* Community stats */}
          <View style={styles.statsRow}>
            <Text style={styles.statText}>👁 {watchers} watched</Text>
            <Text style={styles.statText}>♥ {likes} likes</Text>
            <Text style={styles.statText}>
              ★ {avgRating ? (Math.round(avgRating) / 2).toFixed(1) : '—'} ({totalRatings})
            </Text>
          </View>

          {/* Actions */}
          <View style={styles.actions}>
            <Pressable style={[styles.action, logged && styles.actionActive]} onPress={toggleLog}>
              <Text style={[styles.actionText, logged && { color: colors.green }]}>
                {logged ? '✓ Logged' : 'Log'}
              </Text>
            </Pressable>
            <Pressable style={[styles.action, liked && styles.actionActive]} onPress={toggleLike}>
              <Text style={[styles.actionText, liked && { color: colors.red }]}>
                {liked ? '♥ Liked' : '♡ Like'}
              </Text>
            </Pressable>
            <Pressable style={[styles.action, watchlisted && styles.actionActive]} onPress={toggleWatchlist}>
              <Text style={[styles.actionText, watchlisted && { color: colors.teal }]}>
                {watchlisted ? '✓ Watchlist' : '+ Watchlist'}
              </Text>
            </Pressable>
            <Pressable style={styles.action} onPress={openListPicker}>
              <Text style={styles.actionText}>≡ List</Text>
            </Pressable>
          </View>

          <View style={styles.rateBox}>
            <Text style={styles.rateLabel}>{myStars > 0 ? 'Your rating' : 'Rate this match'}</Text>
            <Stars value={myStars} size={28} onRate={rate} />
          </View>

          {/* Prediction */}
          {prediction && (
            <>
              <SectionTitle>Prediction</SectionTitle>
              <View style={styles.predCard}>
                <View style={styles.predBar}>
                  <View style={{ flex: prediction.home_win_prob, backgroundColor: colors.orange }} />
                  <View style={{ flex: prediction.draw_prob, backgroundColor: colors.textFaint }} />
                  <View style={{ flex: prediction.away_win_prob, backgroundColor: colors.blue }} />
                </View>
                <View style={styles.predLabels}>
                  <Text style={[styles.predLabel, { color: colors.orange }]}>
                    {Math.round(prediction.home_win_prob * 100)}% home
                  </Text>
                  <Text style={styles.predLabel}>{Math.round(prediction.draw_prob * 100)}% draw</Text>
                  <Text style={[styles.predLabel, { color: colors.blue }]}>
                    {Math.round(prediction.away_win_prob * 100)}% away
                  </Text>
                </View>
              </View>
            </>
          )}

          {/* Comments */}
          <SectionTitle>Comments</SectionTitle>
          {session ? (
            <View style={styles.commentForm}>
              <Input
                placeholder="Share your thoughts on this match..."
                value={commentBody}
                onChangeText={setCommentBody}
                multiline
                maxLength={2000}
                style={{ minHeight: 70, textAlignVertical: 'top' }}
              />
              <Button title="Post" onPress={postComment} loading={posting} disabled={!commentBody.trim()} />
            </View>
          ) : (
            <Pressable onPress={() => router.push('/login')}>
              <Text style={styles.signInHint}>Sign in to join the conversation →</Text>
            </Pressable>
          )}
          {comments.length === 0 ? (
            <Text style={styles.noComments}>No comments yet. Be the first.</Text>
          ) : (
            comments.map((c) => (
              <View key={c.id} style={styles.comment}>
                <Pressable
                  style={styles.commentHeader}
                  onPress={() => c.user && router.push(`/member/${c.user.username}`)}
                >
                  <Avatar url={c.user?.avatar_url} username={c.user?.username} size={28} />
                  <Text style={styles.commentUser}>{c.user?.username ?? 'unknown'}</Text>
                  <Text style={styles.commentTime}>{timeAgo(c.created_at)}</Text>
                </Pressable>
                <Text style={styles.commentBody}>{c.body}</Text>
              </View>
            ))
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={listPickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setListPickerOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setListPickerOpen(false)}>
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <Text style={styles.modalTitle}>Add to list</Text>
            {myLists.length === 0 ? (
              <Pressable
                onPress={() => {
                  setListPickerOpen(false)
                  router.push('/lists/create')
                }}
              >
                <Text style={styles.modalEmpty}>
                  You have no lists yet. Tap here to create one.
                </Text>
              </Pressable>
            ) : (
              <ScrollView style={{ maxHeight: 320 }}>
                {myLists.map((l) => {
                  const added = addedListIds.has(l.id)
                  return (
                    <Pressable key={l.id} style={styles.modalRow} onPress={() => toggleInList(l.id)}>
                      <Text style={styles.modalRowName} numberOfLines={1}>{l.name}</Text>
                      <Text style={[styles.modalRowState, added && { color: colors.green }]}>
                        {added ? '✓ Added' : '+ Add'}
                      </Text>
                    </Pressable>
                  )
                })}
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: 60 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scoreCard: {
    backgroundColor: colors.cardAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
  },
  compName: {
    color: colors.textSub,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  scoreRow: { flexDirection: 'row', alignItems: 'center' },
  scoreTeam: { flex: 1, alignItems: 'center', gap: 6 },
  bigLogo: { width: 52, height: 52 },
  logoPh: { backgroundColor: colors.card, borderRadius: 26 },
  scoreTeamName: { color: colors.text, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  scoreCenter: { alignItems: 'center', paddingHorizontal: spacing.md, gap: 4 },
  bigScore: { color: colors.text, fontSize: 32, fontWeight: '700' },
  vs: { color: colors.textSub, fontSize: 20 },
  statusTag: { color: colors.textSub, fontSize: 11, textAlign: 'center' },
  venue: { color: colors.textFaint, fontSize: 12, textAlign: 'center', marginTop: spacing.md },
  blurb: {
    color: colors.textSub,
    fontSize: 13,
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: spacing.md,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  statText: { color: colors.textSub, fontSize: 13 },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  action: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: 'center',
  },
  actionActive: { borderColor: colors.green, backgroundColor: '#1f261f' },
  actionText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  rateBox: {
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginTop: spacing.sm,
  },
  rateLabel: { color: colors.textSub, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  predCard: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  predBar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden' },
  predLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  predLabel: { color: colors.textSub, fontSize: 12 },
  commentForm: { gap: spacing.sm, marginBottom: spacing.lg },
  signInHint: { color: colors.orange, fontSize: 13, marginBottom: spacing.lg },
  noComments: { color: colors.textFaint, fontSize: 13 },
  comment: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: spacing.md,
    gap: 6,
  },
  commentHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  commentUser: { color: colors.text, fontSize: 13, fontWeight: '600', flex: 1 },
  commentTime: { color: colors.textFaint, fontSize: 11 },
  commentBody: { color: colors.text, fontSize: 14, lineHeight: 20 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: colors.cardAlt,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    paddingBottom: 40,
  },
  modalTitle: { color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: spacing.md },
  modalEmpty: { color: colors.orange, fontSize: 14, paddingVertical: spacing.md },
  modalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.md,
  },
  modalRowName: { color: colors.text, fontSize: 14, flex: 1 },
  modalRowState: { color: colors.textSub, fontSize: 13, fontWeight: '600' },
})
