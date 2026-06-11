import { NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase-server'

const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000

export async function PATCH(request: Request) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { username, avatar_url, bio, favorite_team_id } = await request.json()

  const { data: current } = await supabase
    .from('users')
    .select('username, username_changed_at, avatar_changed_at')
    .eq('id', session.user.id)
    .single()

  const now = Date.now()

  if (username !== undefined) {
    if (typeof username !== 'string' || username.length < 2 || username.length > 30) {
      return NextResponse.json({ error: 'Username must be 2–30 characters' }, { status: 400 })
    }
    if (!/^[a-zA-Z0-9_]+$/.test(username)) {
      return NextResponse.json({ error: 'Username can only contain letters, numbers and underscores' }, { status: 400 })
    }

    const changedAt = current?.username_changed_at ? new Date(current.username_changed_at).getTime() : 0
    const isNewUsername = username !== current?.username
    if (isNewUsername && changedAt && now - changedAt < TWENTY_FOUR_HOURS) {
      const nextChange = new Date(changedAt + TWENTY_FOUR_HOURS)
      const hours = Math.ceil((nextChange.getTime() - now) / 3600000)
      return NextResponse.json(
        { error: `Username can only be changed once per day. Try again in ${hours} hour${hours === 1 ? '' : 's'}.` },
        { status: 429 }
      )
    }

    // ilike = case-insensitive: "Burak" and "burak" are the same name
    const { data: taken } = await supabase
      .from('users')
      .select('id')
      .ilike('username', username)
      .neq('id', session.user.id)
      .maybeSingle()

    if (taken) {
      return NextResponse.json({ error: 'Username is already taken' }, { status: 409 })
    }
  }

  if (bio !== undefined && bio !== null) {
    if (typeof bio !== 'string' || bio.length > 200) {
      return NextResponse.json({ error: 'Bio must be at most 200 characters' }, { status: 400 })
    }
  }

  // Preset avatars (/avatars/...) and removing your photo (null) are always
  // allowed — only uploaded photos carry the once-a-day cooldown, so a failed
  // upload never leaves you stuck.
  const isUploadedAvatar =
    avatar_url !== undefined && avatar_url !== null && !avatar_url.startsWith('/avatars/')

  if (avatar_url !== undefined && avatar_url !== null) {
    // Only a built-in preset path or an https URL — blocks javascript:/data: etc.
    const okScheme = avatar_url.startsWith('/avatars/') || avatar_url.startsWith('https://')
    if (typeof avatar_url !== 'string' || avatar_url.length > 500 || !okScheme) {
      return NextResponse.json({ error: 'Invalid avatar URL' }, { status: 400 })
    }
    if (isUploadedAvatar) {
      const changedAt = current?.avatar_changed_at ? new Date(current.avatar_changed_at).getTime() : 0
      if (changedAt && now - changedAt < TWENTY_FOUR_HOURS) {
        const nextChange = new Date(changedAt + TWENTY_FOUR_HOURS)
        const hours = Math.ceil((nextChange.getTime() - now) / 3600000)
        return NextResponse.json(
          { error: `Profile photo can only be changed once per day. Try again in ${hours} hour${hours === 1 ? '' : 's'}.` },
          { status: 429 }
        )
      }
    }
  }

  const updates: Record<string, string | null> = {}
  if (username !== undefined) {
    updates.username = username
    if (username !== current?.username) updates.username_changed_at = new Date().toISOString()
  }
  if (avatar_url !== undefined) {
    updates.avatar_url = avatar_url
    // Only stamp the cooldown clock for uploaded photos
    if (isUploadedAvatar) updates.avatar_changed_at = new Date().toISOString()
  }
  if (bio !== undefined) updates.bio = bio
  if (favorite_team_id !== undefined) {
    if (favorite_team_id !== null && typeof favorite_team_id !== 'string') {
      return NextResponse.json({ error: 'Invalid team' }, { status: 400 })
    }
    updates.favorite_team_id = favorite_team_id
  }

  const { error } = await supabase
    .from('users')
    .update(updates)
    .eq('id', session.user.id)

  if (error) {
    console.error('profile update failed:', error.message)
    return NextResponse.json(
      { error: "We couldn't save your changes right now. Please try again." },
      { status: 500 }
    )
  }
  return NextResponse.json({ ok: true })
}
