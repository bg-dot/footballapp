import Link from '@/components/LocaleLink'
import FollowButton from '@/components/FollowButton'
import Avatar from '@/components/Avatar'
import { createSupabaseAdminClient } from '@/lib/supabase-server'

export type SuggestedUser = {
  id: string
  username: string
  avatar_url: string | null
  reason: string
}

/**
 * Server-side suggestion query, shared by /welcome and the feed's
 * no-follows state: people who support the same team first, then the
 * most-followed accounts. Never includes `forUserId` or anyone they follow.
 */
const REASONS = {
  en: { sameTeam: 'Supports your team', popular: 'Popular on 90X' },
  tr: { sameTeam: 'Senin takımını tutuyor', popular: "90X'te popüler" },
}

export async function getFollowSuggestions(
  forUserId: string,
  favoriteTeamId: string | null,
  limit = 6,
  locale: 'en' | 'tr' = 'en'
): Promise<SuggestedUser[]> {
  const supabase = createSupabaseAdminClient()

  const [{ data: already }, sameTeamRes, recentFollowsRes] = await Promise.all([
    supabase.from('user_follows').select('following_id').eq('follower_id', forUserId),
    favoriteTeamId
      ? supabase
          .from('users')
          .select('id, username, avatar_url')
          .eq('favorite_team_id', favoriteTeamId)
          .eq('is_test', false)
          .eq('is_editorial', false)
          .neq('id', forUserId)
          .limit(limit)
      : Promise.resolve({ data: [] as { id: string; username: string; avatar_url: string | null }[] }),
    // Most-followed, approximated from the most recent follow edges — cheap
    // and fine at this scale (no group-by needed without an RPC).
    supabase
      .from('user_follows')
      .select('following_id')
      .order('created_at', { ascending: false })
      .limit(1000),
  ])

  const excluded = new Set<string>([forUserId, ...(already ?? []).map(r => r.following_id)])
  const suggestions: SuggestedUser[] = []

  for (const u of sameTeamRes.data ?? []) {
    if (excluded.has(u.id) || !u.username) continue
    excluded.add(u.id)
    suggestions.push({ ...u, reason: REASONS[locale].sameTeam })
    if (suggestions.length >= limit) return suggestions
  }

  const counts = new Map<string, number>()
  for (const r of recentFollowsRes.data ?? []) {
    counts.set(r.following_id, (counts.get(r.following_id) ?? 0) + 1)
  }
  const popularIds = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id)
    .filter(id => !excluded.has(id))
    .slice(0, limit - suggestions.length)

  if (popularIds.length > 0) {
    const { data: popular } = await supabase
      .from('users')
      .select('id, username, avatar_url')
      .in('id', popularIds)
      .eq('is_test', false)
      .eq('is_editorial', false)
    for (const u of popular ?? []) {
      if (!u.username) continue
      suggestions.push({ ...u, reason: REASONS[locale].popular })
    }
  }

  return suggestions
}

export default function FollowSuggestions({ users }: { users: SuggestedUser[] }) {
  if (users.length === 0) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {users.map(u => (
        <div
          key={u.id}
          style={{
            display: 'flex', alignItems: 'center', gap: '12px',
            background: '#1e1e1e', border: '1px solid #2e2e2e', borderRadius: '6px',
            padding: '10px 14px',
          }}
        >
          <Avatar url={u.avatar_url} username={u.username} size={34} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <Link href={`/members/${u.username}`} style={{ fontSize: '14px', fontWeight: 700, color: '#eee8dc' }}>
              @{u.username}
            </Link>
            <div style={{ fontSize: '11px', color: '#6a6460' }}>{u.reason}</div>
          </div>
          <FollowButton userId={u.id} initialFollowing={false} firstFollowSurface />
        </div>
      ))}
    </div>
  )
}
