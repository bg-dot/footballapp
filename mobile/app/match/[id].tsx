import { useCallback, useRef, useState } from 'react'
import { captureRef } from 'react-native-view-shot'
import * as Sharing from 'expo-sharing'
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
import { scheduleMatchReminder, cancelMatchReminder } from '../../lib/notifications'
import { useAuth } from '../../lib/auth'
import Stars from '../../components/Stars'
import Avatar from '../../components/Avatar'
import MatchBsdData, { BsdMatchData } from '../../components/MatchBsdData'
import { Screen, SectionTitle, Input, Button, Loading } from '../../components/UI'
import { formatKickoff, statusLabel, timeAgo } from '../../lib/format'
import { colors, radius, spacing } from '../../constants/theme'

type MatchDetail = Match & { venue: string | null }

export default function MatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { session, profile } = useAuth()
  const router = useRouter()

  const [match, setMatch] = useState<MatchDetail | null>(null)
  const [avgRating, setAvgRating] = useState<number | null>(null)
  const [totalRatings, setTotalRatings] = useState(0)
  const [watchers, setWatchers] = useState(0)
  const [likes, setLikes] = useState(0)
  const [prediction, setPrediction] = useState<Prediction | null>(null)
  const [bsdData, setBsdData] = useState<BsdMatchData | null>(null)
  const [comments, setComments] = useState<Comment[]>([])
  const [loading, setLoading] = useState(true)

  // current user's interaction state
  const [logged, setLogged] = useState(false)
  const [liked, setLiked] = useState(false)
  const [watchlisted, setWatchlisted] = useState(false)
  const [attended, setAttended] = useState(false)
  const [attendedWith, setAttendedWith] = useState<{ name: string; isUser: boolean } | null>(null)
  const [withInput, setWithInput] = useState('')
  const [withEditing, setWithEditing] = useState(false)
  const [myStars, setMyStars] = useState(0)
  const [commentBody, setCommentBody] = useState('')
  const [posting, setPosting] = useState(false)
  const [listPickerOpen, setListPickerOpen] = useState(false)
  const [myLists, setMyLists] = useState<UserList[]>([])
  const [addedListIds, setAddedListIds] = useState<Set<string>>(new Set())
  const [likedComments, setLikedComments] = useState<Set<string>>(new Set())
  const [replyingTo, setReplyingTo] = useState<string | null>(null)
  const [replyText, setReplyText] = useState('')
  const [replyPosting, setReplyPosting] = useState(false)
  const shareCardRef = useRef<View>(null)
  const [sharing, setSharing] = useState(false)
  const ticketRef = useRef<View>(null)
  const [ticketOpen, setTicketOpen] = useState(false)
  const [ticketSharing, setTicketSharing] = useState(false)

  async function shareTicket() {
    if (ticketSharing) return
    setTicketSharing(true)
    try {
      const uri = await captureRef(ticketRef, { format: 'jpg', quality: 0.92 })
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'image/jpeg' })
      }
    } catch {
      // share sheet dismissed or capture failed
    }
    setTicketSharing(false)
  }

  // Captures the hidden share card view as an image and opens the share sheet
  async function shareMatch() {
    if (sharing) return
    setSharing(true)
    try {
      const uri = await captureRef(shareCardRef, { format: 'png', quality: 1 })
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'image/png' })
      }
    } catch {
      // user dismissed the share sheet or capture failed; nothing to do
    }
    setSharing(false)
  }

  async function load() {
    if (!id) return
    const [matchRes, ratingRes, watchRes, likesRes, predRes, bsdRes, commentsRes] = await Promise.all([
      supabase.from('matches').select(`${MATCH_CARD_SELECT}, venue`).eq('id', id).maybeSingle(),
      supabase.from('match_rating_summary').select('avg_rating, total_ratings').eq('match_id', id).maybeSingle(),
      supabase.from('match_watch_summary').select('total_watchers').eq('match_id', id).maybeSingle(),
      supabase.from('user_match_likes').select('id', { count: 'exact', head: true }).eq('match_id', id),
      supabase.from('match_predictions').select('*').eq('match_id', id).maybeSingle(),
      supabase.from('bsd_match_data').select('lineups, incidents, stats').eq('match_id', id).maybeSingle(),
      supabase.from('comments')
        .select('id, body, created_at, likes_count, user:users(id, username, avatar_url)')
        .eq('match_id', id).is('parent_id', null)
        .order('created_at', { ascending: false }).limit(20),
    ])
    setMatch((matchRes.data as unknown as MatchDetail) ?? null)
    // A summary row with total_ratings = 0 stores avg_rating = 0 as a
    // placeholder — treat it as "no ratings", not a 0-star average.
    setAvgRating((ratingRes.data?.total_ratings ?? 0) > 0 ? ratingRes.data?.avg_rating ?? null : null)
    setTotalRatings(ratingRes.data?.total_ratings ?? 0)
    setWatchers(watchRes.data?.total_watchers ?? 0)
    setLikes(likesRes.count ?? 0)
    setPrediction((predRes.data as Prediction) ?? null)
    setBsdData((bsdRes.data as BsdMatchData) ?? null)

    // Attach replies to their parent comments (oldest first, like a thread)
    let topComments = (commentsRes.data as unknown as Comment[]) ?? []
    if (topComments.length > 0) {
      const { data: replies } = await supabase
        .from('comments')
        .select('id, body, created_at, likes_count, parent_id, user:users(id, username, avatar_url)')
        .in('parent_id', topComments.map((c) => c.id))
        .order('created_at', { ascending: true })
      const byParent: Record<string, Comment[]> = {}
      for (const r of (replies ?? []) as any[]) {
        ;(byParent[r.parent_id] ??= []).push(r)
      }
      topComments = topComments.map((c) => ({ ...c, replies: byParent[c.id] ?? [] }))
    }
    setComments(topComments)

    if (session && topComments.length > 0) {
      const allIds = topComments.flatMap((c) => [c.id, ...(c.replies ?? []).map((r) => r.id)])
      const { data: myLikes } = await supabase
        .from('comment_likes')
        .select('comment_id')
        .eq('user_id', session.user.id)
        .in('comment_id', allIds)
      setLikedComments(new Set(((myLikes ?? []) as { comment_id: string }[]).map((r) => r.comment_id)))
    } else {
      setLikedComments(new Set())
    }

    if (session) {
      const uid = session.user.id
      const [logRes, likeRes, wlRes, myRatingRes, attendedRes, withRes] = await Promise.all([
        supabase.from('user_match_logs').select('id').eq('user_id', uid).eq('match_id', id).maybeSingle(),
        supabase.from('user_match_likes').select('id').eq('user_id', uid).eq('match_id', id).maybeSingle(),
        supabase.from('user_match_watchlist').select('id').eq('user_id', uid).eq('match_id', id).maybeSingle(),
        supabase.from('user_match_ratings').select('rating').eq('user_id', uid).eq('match_id', id).maybeSingle(),
        // separate queries: these columns only exist after their migrations
        supabase.from('user_match_logs').select('attended').eq('user_id', uid).eq('match_id', id).maybeSingle(),
        supabase.from('user_match_logs').select('attended_with, attended_with_user_id').eq('user_id', uid).eq('match_id', id).maybeSingle(),
      ])
      setLogged(!!logRes.data)
      setLiked(!!likeRes.data)
      setWatchlisted(!!wlRes.data)
      setMyStars(myRatingRes.data ? Math.round(myRatingRes.data.rating) / 2 : 0)
      setAttended(!!(attendedRes.data as { attended?: boolean } | null)?.attended)
      const withRow = withRes.data as { attended_with?: string | null; attended_with_user_id?: string | null } | null
      setAttendedWith(withRow?.attended_with
        ? { name: withRow.attended_with, isUser: !!withRow.attended_with_user_id }
        : null)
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
      cancelMatchReminder(id)
    } else {
      await supabase.from('user_match_watchlist').insert({ user_id: uid, match_id: id })
      setWatchlisted(true)
      // local reminder 15 min before kickoff (only for future matches)
      if (match && match.status === 'scheduled') {
        scheduleMatchReminder(match)
      }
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

  // "I was at the stadium" implies the match is logged
  async function toggleAttended() {
    if (!requireAuth() || !id) return
    const uid = session!.user.id
    const { data: existing } = await supabase
      .from('user_match_logs')
      .select('id, attended')
      .eq('user_id', uid)
      .eq('match_id', id)
      .maybeSingle()
    if (existing) {
      const next = !existing.attended
      await supabase.from('user_match_logs')
        .update(next ? { attended: next } : { attended: next, attended_with: null, attended_with_user_id: null })
        .eq('id', existing.id)
      setAttended(next)
      if (!next) setAttendedWith(null)
    } else {
      await supabase.from('user_match_logs').insert({ user_id: uid, match_id: id, attended: true })
      setAttended(true)
      setLogged(true)
      setWatchers((w) => w + 1)
    }
  }

  // Free text, or a linked user when the name matches an existing username
  async function saveWatchedWith() {
    if (!requireAuth() || !id) return
    const name = withInput.trim() || null
    let companionId: string | null = null
    let companionName = name
    if (name) {
      const { data: companion } = await supabase
        .from('users')
        .select('id, username')
        .ilike('username', name)
        .neq('id', session!.user.id)
        .maybeSingle()
      if (companion) {
        companionId = companion.id
        companionName = companion.username
      }
    }
    const { error } = await supabase
      .from('user_match_logs')
      .update({ attended_with: companionName, attended_with_user_id: companionId })
      .eq('user_id', session!.user.id)
      .eq('match_id', id)
      .eq('attended', true)
    if (!error) {
      setAttendedWith(companionName ? { name: companionName, isUser: !!companionId } : null)
      setWithEditing(false)
      setWithInput('')
    }
  }

  function bumpCommentLikes(commentId: string, delta: number) {
    setComments((prev) => prev.map((c) => {
      if (c.id === commentId) return { ...c, likes_count: Math.max(0, c.likes_count + delta) }
      if (c.replies?.some((r) => r.id === commentId)) {
        return {
          ...c,
          replies: c.replies.map((r) =>
            r.id === commentId ? { ...r, likes_count: Math.max(0, r.likes_count + delta) } : r
          ),
        }
      }
      return c
    }))
  }

  // comments.likes_count is kept in sync by a DB trigger on comment_likes
  async function toggleCommentLike(commentId: string) {
    if (!requireAuth()) return
    const uid = session!.user.id
    const wasLiked = likedComments.has(commentId)
    setLikedComments((prev) => {
      const next = new Set(prev)
      if (wasLiked) next.delete(commentId)
      else next.add(commentId)
      return next
    })
    bumpCommentLikes(commentId, wasLiked ? -1 : 1)
    const { error } = wasLiked
      ? await supabase.from('comment_likes').delete().eq('user_id', uid).eq('comment_id', commentId)
      : await supabase.from('comment_likes').insert({ user_id: uid, comment_id: commentId })
    if (error) {
      // revert optimistic update
      setLikedComments((prev) => {
        const next = new Set(prev)
        if (wasLiked) next.add(commentId)
        else next.delete(commentId)
        return next
      })
      bumpCommentLikes(commentId, wasLiked ? 1 : -1)
    }
  }

  async function postReply(parentId: string) {
    if (!requireAuth() || !id) return
    const body = replyText.trim()
    if (!body) return
    setReplyPosting(true)
    const { data } = await supabase
      .from('comments')
      .insert({ user_id: session!.user.id, match_id: id, body, parent_id: parentId })
      .select('id, body, created_at, likes_count, user:users(id, username, avatar_url)')
      .single()
    setReplyPosting(false)
    if (data) {
      setComments((prev) => prev.map((c) =>
        c.id === parentId
          ? { ...c, replies: [...(c.replies ?? []), data as unknown as Comment] }
          : c
      ))
      setReplyText('')
      setReplyingTo(null)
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
  const blurbIncidents = bsdData?.incidents && 'incidents' in bsdData.incidents ? bsdData.incidents.incidents : null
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
            <Text style={styles.blurb}>{matchBlurb(match, prediction, blurbIncidents)}</Text>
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

          <Pressable
            style={[styles.attendRow, attended && styles.attendRowActive]}
            onPress={toggleAttended}
          >
            <Text style={[styles.attendText, attended && { color: colors.gold }]}>
              🏟️ {attended ? 'I was at the stadium' : 'Watched it at the stadium?'}
            </Text>
            <Text style={[styles.attendMark, attended && { color: colors.gold }]}>
              {attended ? '✓' : '+'}
            </Text>
          </Pressable>

          {attended && (
            <>
              <Pressable style={styles.ticketLink} onPress={() => setTicketOpen(true)}>
                <Text style={styles.ticketLinkText}>🎟 View your matchday ticket</Text>
              </Pressable>
              {withEditing ? (
                <View style={styles.withRow}>
                  <Input
                    placeholder="Name or @username"
                    value={withInput}
                    onChangeText={setWithInput}
                    maxLength={50}
                    autoFocus
                    style={{ flex: 1 }}
                  />
                  <Pressable style={styles.withSave} onPress={saveWatchedWith}>
                    <Text style={styles.withSaveText}>Save</Text>
                  </Pressable>
                  <Pressable onPress={() => { setWithEditing(false); setWithInput('') }} hitSlop={6}>
                    <Text style={styles.withCancel}>Cancel</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  style={styles.withLine}
                  onPress={() => { setWithEditing(true); setWithInput(attendedWith?.name ?? '') }}
                >
                  <Text style={styles.withText}>
                    {attendedWith
                      ? `Watched with ${attendedWith.isUser ? '@' : ''}${attendedWith.name} · edit`
                      : '+ Who did you watch it with?'}
                  </Text>
                </Pressable>
              )}
            </>
          )}

          <View style={styles.rateBox}>
            <Text style={styles.rateLabel}>{myStars > 0 ? 'Your rating' : 'Rate this match'}</Text>
            <Stars value={myStars} size={28} onRate={rate} />
          </View>

          <Pressable style={styles.shareBtn} onPress={shareMatch} disabled={sharing}>
            <Text style={styles.shareBtnText}>
              {sharing ? 'Preparing card...' : '↗ Share this match'}
            </Text>
          </Pressable>

          {/* Stats / Lineups / Timeline from BSD enrichment */}
          {bsdData && (
            <View style={{ marginTop: spacing.lg }}>
              <MatchBsdData
                data={bsdData}
                homeName={match.home_team?.name ?? 'Home'}
                awayName={match.away_team?.name ?? 'Away'}
              />
            </View>
          )}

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
                {prediction.likely_home_score != null && prediction.likely_away_score != null && (
                  <View style={styles.likelyScore}>
                    <Text style={styles.likelyScoreLabel}>Most likely score</Text>
                    <Text style={styles.likelyScoreValue}>
                      {prediction.likely_home_score} – {prediction.likely_away_score}
                      {prediction.score_prob != null && (
                        <Text style={styles.likelyScoreProb}>  {Math.round(prediction.score_prob * 100)}%</Text>
                      )}
                    </Text>
                  </View>
                )}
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
                <View style={styles.commentActions}>
                  <Pressable onPress={() => toggleCommentLike(c.id)} hitSlop={8}>
                    <Text style={[styles.commentAction, likedComments.has(c.id) && { color: colors.red }]}>
                      {likedComments.has(c.id) ? '♥' : '♡'} {c.likes_count}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      if (!requireAuth()) return
                      setReplyingTo(replyingTo === c.id ? null : c.id)
                      setReplyText('')
                    }}
                    hitSlop={8}
                  >
                    <Text style={styles.commentAction}>
                      {replyingTo === c.id ? 'Cancel' : 'Reply'}
                    </Text>
                  </Pressable>
                </View>

                {replyingTo === c.id && (
                  <View style={styles.replyForm}>
                    <Input
                      placeholder={`Reply to ${c.user?.username ?? 'this comment'}...`}
                      value={replyText}
                      onChangeText={setReplyText}
                      multiline
                      maxLength={2000}
                      autoFocus
                      style={{ minHeight: 50, textAlignVertical: 'top' }}
                    />
                    <Button
                      title="Reply"
                      onPress={() => postReply(c.id)}
                      loading={replyPosting}
                      disabled={!replyText.trim()}
                    />
                  </View>
                )}

                {(c.replies?.length ?? 0) > 0 && (
                  <View style={styles.replies}>
                    {c.replies!.map((r) => (
                      <View key={r.id} style={styles.reply}>
                        <Pressable
                          style={styles.commentHeader}
                          onPress={() => r.user && router.push(`/member/${r.user.username}`)}
                        >
                          <Avatar url={r.user?.avatar_url} username={r.user?.username} size={22} />
                          <Text style={styles.commentUser}>{r.user?.username ?? 'unknown'}</Text>
                          <Text style={styles.commentTime}>{timeAgo(r.created_at)}</Text>
                        </Pressable>
                        <Text style={[styles.commentBody, { fontSize: 13 }]}>{r.body}</Text>
                        <Pressable onPress={() => toggleCommentLike(r.id)} hitSlop={8}>
                          <Text style={[styles.commentAction, likedComments.has(r.id) && { color: colors.red }]}>
                            {likedComments.has(r.id) ? '♥' : '♡'} {r.likes_count}
                          </Text>
                        </Pressable>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            ))
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Hidden share card, rendered off-screen and captured as an image */}
      <View style={styles.shareCardWrap} pointerEvents="none">
        <View ref={shareCardRef} collapsable={false} style={styles.shareCard}>
          <Text style={styles.shareComp}>
            {competition?.name ?? 'Football'}{match.round ? ` · ${match.round}` : ''}
          </Text>
          <Text style={styles.shareTeams} numberOfLines={2}>
            {match.home_team?.name}{'\n'}{match.away_team?.name}
          </Text>
          <Text style={styles.shareScore}>
            {hasScore ? `${match.home_score} – ${match.away_score}` : 'vs'}
          </Text>
          {(myStars > 0 || avgRating) && (
            <Text style={styles.shareStars}>
              {'★'.repeat(Math.round(myStars > 0 ? myStars : Math.round(avgRating ?? 0) / 2))}
              {'☆'.repeat(5 - Math.round(myStars > 0 ? myStars : Math.round(avgRating ?? 0) / 2))}
              {myStars > 0 && profile ? `  by ${profile.username}` : ''}
            </Text>
          )}
          <Text style={styles.shareBlurb} numberOfLines={2}>{matchBlurb(match, prediction, blurbIncidents)}</Text>
          <Text style={styles.shareBrand}>90X · Track Football. Share Football.</Text>
        </View>
      </View>

      {/* Digital matchday ticket */}
      <Modal
        visible={ticketOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setTicketOpen(false)}
      >
        <Pressable style={styles.ticketBackdrop} onPress={() => setTicketOpen(false)}>
          <Pressable onPress={() => {}}>
            <View ref={ticketRef} collapsable={false} style={styles.ticket}>
              {/* left: stadium block */}
              <View style={styles.ticketPhoto}>
                <Text style={{ fontSize: 34 }}>🏟️</Text>
                <Text style={styles.ticketPhotoText} numberOfLines={2}>
                  {(match.venue ?? competition?.name ?? 'Matchday').toUpperCase()}
                </Text>
              </View>
              {/* middle: white panel */}
              <View style={styles.ticketPanel}>
                <Text style={styles.ticketBrand}>90X · MATCHDAY TICKET</Text>
                <View style={styles.ticketTeamsRow}>
                  <View style={styles.ticketTeamCol}>
                    {match.home_team?.logo_url ? (
                      <Image source={{ uri: match.home_team.logo_url }} style={styles.ticketLogo} contentFit="contain" />
                    ) : <View style={[styles.ticketLogo, styles.ticketLogoPh]} />}
                    <Text style={styles.ticketTeamName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{match.home_team?.name}</Text>
                  </View>
                  <Text style={styles.ticketVs}>VS</Text>
                  <View style={styles.ticketTeamCol}>
                    {match.away_team?.logo_url ? (
                      <Image source={{ uri: match.away_team.logo_url }} style={styles.ticketLogo} contentFit="contain" />
                    ) : <View style={[styles.ticketLogo, styles.ticketLogoPh]} />}
                    <Text style={styles.ticketTeamName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{match.away_team?.name}</Text>
                  </View>
                </View>
                <Text style={styles.ticketHolderLabel}>
                  {attendedWith ? 'TICKET HOLDERS' : 'TICKET HOLDER'}
                </Text>
                <Text style={styles.ticketHolder} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                  @{profile?.username ?? 'fan'}
                  {attendedWith ? `  &  ${attendedWith.isUser ? '@' : ''}${attendedWith.name}` : ''}
                </Text>
                <Text style={styles.ticketDate}>
                  {new Date(match.kickoff_at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()}
                  {'  ·  '}
                  {new Date(match.kickoff_at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                </Text>
              </View>
              {/* right: stub */}
              <View style={styles.ticketStub}>
                {[7, 4, 9, 3, 6, 8, 4, 10, 5, 7, 3, 8].map((h, i) => (
                  <View key={i} style={{ width: 26, height: h / 2.5, backgroundColor: '#f5f2ea', marginBottom: 2 }} />
                ))}
                <Text style={styles.ticketStubBrand}>90X</Text>
              </View>
            </View>
            <Pressable style={styles.ticketShareBtn} onPress={shareTicket} disabled={ticketSharing}>
              <Text style={styles.ticketShareText}>
                {ticketSharing ? 'Preparing...' : '⬇ Save / share as JPG'}
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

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
  attendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    marginTop: spacing.sm,
  },
  attendRowActive: {
    borderColor: 'rgba(200,160,64,0.4)',
    backgroundColor: 'rgba(200,160,64,0.08)',
  },
  attendText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  attendMark: { color: colors.textSub, fontSize: 16, fontWeight: '700' },
  ticketLink: { alignItems: 'center', marginTop: spacing.sm },
  ticketLinkText: { color: colors.gold, fontSize: 13, fontWeight: '600' },
  withRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  withSave: {
    backgroundColor: colors.orange,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  withSaveText: { color: '#1a1a1a', fontSize: 12, fontWeight: '700' },
  withCancel: { color: colors.textFaint, fontSize: 12 },
  withLine: { alignItems: 'center', marginTop: 6 },
  withText: { color: colors.textSub, fontSize: 12 },
  ticketBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  ticket: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 380,
    height: 190,
    borderRadius: 12,
    overflow: 'hidden',
  },
  ticketPhoto: {
    width: 84,
    backgroundColor: '#10151c',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 6,
  },
  ticketPhotoText: { color: colors.textSub, fontSize: 8, textAlign: 'center', letterSpacing: 0.5 },
  ticketPanel: {
    flex: 1,
    backgroundColor: '#f5f2ea',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  ticketBrand: { color: colors.orange, fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  ticketTeamsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 10,
  },
  ticketTeamCol: { alignItems: 'center', gap: 4, flex: 1 },
  ticketLogo: { width: 34, height: 34 },
  ticketLogoPh: { backgroundColor: '#141414', borderRadius: 17 },
  ticketTeamName: { color: '#141414', fontSize: 10, fontWeight: '800', textAlign: 'center' },
  ticketVs: { color: '#8a8278', fontSize: 10, fontWeight: '800' },
  ticketHolderLabel: { color: '#8a8278', fontSize: 8, fontWeight: '700', letterSpacing: 1, marginTop: 10 },
  ticketHolder: { color: '#141414', fontSize: 14, fontWeight: '800' },
  ticketDate: { color: '#141414', fontSize: 9, fontWeight: '600', marginTop: 8 },
  ticketStub: {
    width: 48,
    backgroundColor: '#101010',
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderLeftColor: '#8a8278',
    borderStyle: 'dashed',
  },
  ticketStubBrand: { color: colors.orange, fontSize: 10, fontWeight: '800', marginTop: 8 },
  ticketShareBtn: {
    backgroundColor: colors.orange,
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: spacing.md,
  },
  ticketShareText: { color: '#1a1a1a', fontSize: 13, fontWeight: '700' },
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
  commentActions: { flexDirection: 'row', gap: spacing.lg, marginTop: 2 },
  commentAction: { color: colors.textSub, fontSize: 12, fontWeight: '600' },
  replyForm: { gap: spacing.sm, marginTop: spacing.sm, marginLeft: spacing.lg },
  replies: {
    marginTop: spacing.sm,
    marginLeft: spacing.lg,
    borderLeftWidth: 2,
    borderLeftColor: colors.border,
    paddingLeft: spacing.md,
    gap: spacing.sm,
  },
  reply: { gap: 4 },
  likelyScore: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    marginTop: 2,
    alignItems: 'center',
    gap: 2,
  },
  likelyScoreLabel: { color: colors.textSub, fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5 },
  likelyScoreValue: { color: colors.text, fontSize: 18, fontWeight: '700' },
  likelyScoreProb: { color: colors.textFaint, fontSize: 12, fontWeight: '400' },
  shareBtn: {
    alignItems: 'center',
    marginTop: spacing.sm,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: radius.sm,
    backgroundColor: colors.card,
  },
  shareBtnText: { color: colors.textSub, fontSize: 13, fontWeight: '600' },
  shareCardWrap: { position: 'absolute', left: -9999, top: 0 },
  shareCard: {
    width: 360,
    backgroundColor: colors.bg,
    borderWidth: 2,
    borderColor: colors.orange,
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    gap: 12,
  },
  shareComp: { color: colors.textSub, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1 },
  shareTeams: { color: colors.text, fontSize: 22, fontWeight: '700', textAlign: 'center', lineHeight: 30 },
  shareScore: { color: colors.orange, fontSize: 40, fontWeight: '800' },
  shareStars: { color: colors.gold, fontSize: 18 },
  shareBlurb: { color: colors.textSub, fontSize: 13, fontStyle: 'italic', textAlign: 'center' },
  shareBrand: { color: colors.textFaint, fontSize: 11, letterSpacing: 1, marginTop: 6 },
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
