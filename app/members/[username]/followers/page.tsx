import { createSupabaseAdminClient } from '@/lib/supabase-server'
import Link from 'next/link'
import { notFound } from 'next/navigation'

export default async function FollowersPage({
  params,
}: {
  params: Promise<{ username: string }>
}) {
  const { username } = await params
  const supabase = createSupabaseAdminClient()

  const { data: user } = await supabase
    .from('users')
    .select('id, username')
    .eq('username', username)
    .single()

  if (!user) notFound()

  const { data: rows } = await supabase
    .from('user_follows')
    .select('follower:users!user_follows_follower_id_fkey(id, username, avatar_url, bio)')
    .eq('following_id', user.id)
    .order('created_at', { ascending: false })

  const followers = (rows ?? []).map((r: any) => r.follower).filter(Boolean)

  return (
    <div className="container" style={{ padding: '40px 20px', maxWidth: '600px' }}>
      <div style={{ marginBottom: '24px' }}>
        <Link href={`/members/${username}`} style={{ fontSize: '13px', color: '#6a6260' }}>
          ← {username}
        </Link>
        <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '22px', fontWeight: 700, color: '#eee8dc', marginTop: '10px' }}>
          Followers
        </h1>
      </div>

      {followers.length === 0 ? (
        <p style={{ color: '#525050', fontStyle: 'italic' }}>No followers yet.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          {followers.map((u: any) => (
            <UserRow key={u.id} user={u} />
          ))}
        </div>
      )}
    </div>
  )
}

function UserRow({ user }: { user: any }) {
  return (
    <Link href={`/members/${user.username}`} style={{ textDecoration: 'none' }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: '14px',
        padding: '12px 16px', borderRadius: '6px',
        transition: 'background 0.1s',
      }}
        onMouseEnter={undefined}
        className="user-row"
      >
        <div style={{
          width: '40px', height: '40px', borderRadius: '50%',
          background: '#2e2e2e', flexShrink: 0, overflow: 'hidden',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '16px', color: '#525050',
        }}>
          {user.avatar_url
            ? <img src={user.avatar_url} alt={user.username} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : user.username[0].toUpperCase()
          }
        </div>
        <div>
          <div style={{ fontSize: '14px', fontWeight: 600, color: '#ddd8cc' }}>{user.username}</div>
          {user.bio && (
            <div style={{ fontSize: '12px', color: '#6a6260', marginTop: '2px', maxWidth: '400px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user.bio}
            </div>
          )}
        </div>
      </div>
    </Link>
  )
}
