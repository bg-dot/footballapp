import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import { getDiscoverFeedPage, getFollowingFeedPage, getHiddenUserIds } from '@/lib/feed-server'
import { clientIp, rateLimit, tooManyRequests } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const cursorParam = request.nextUrl.searchParams.get('cursor')
  const cursor = cursorParam && !Number.isNaN(Date.parse(cursorParam)) ? cursorParam : undefined
  const requestedTab = request.nextUrl.searchParams.get('tab')

  const authClient = await createSupabaseServerClient()
  const { data: { user } } = await authClient.auth.getUser()

  let followedIds: string[] = []
  if (user) {
    const supabase = createSupabaseAdminClient()
    const { data } = await supabase
      .from('user_follows')
      .select('following_id')
      .eq('follower_id', user.id)
    followedIds = (data ?? []).map(row => row.following_id)
  }

  const tab = requestedTab === 'following' && user ? 'following' : 'discover'
  const rateKey = `feed:${user?.id ?? clientIp(request)}`
  if (!(await rateLimit(rateKey, 60, 60_000))) return tooManyRequests()

  try {
    const hiddenUserIds = await getHiddenUserIds(user?.id ?? null)
    const page = tab === 'following'
      ? await getFollowingFeedPage({
          followedIds: user ? [...new Set([user.id, ...followedIds])] : followedIds,
          cursor,
          userId: user?.id ?? null,
          hiddenUserIds,
        })
      : await getDiscoverFeedPage({
          excludeIds: [],
          cursor,
          userId: user?.id ?? null,
          hiddenUserIds,
        })
    return NextResponse.json(page, {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (error) {
    console.error('[api/feed] failed:', error)
    return NextResponse.json({ error: 'Feed could not be loaded' }, { status: 500 })
  }
}
