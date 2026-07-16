import { createSupabaseServerClient, createSupabaseAdminClient } from '@/lib/supabase-server'
import { NextResponse } from 'next/server'

const REDIRECT_BASE = 'https://footballapp.invalid'

function getSafeRedirectPath(value: string | null) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return '/'
  }

  try {
    const redirectUrl = new URL(value, REDIRECT_BASE)

    if (redirectUrl.origin !== REDIRECT_BASE) {
      return '/'
    }

    return `${redirectUrl.pathname}${redirectUrl.search}${redirectUrl.hash}`
  } catch {
    return '/'
  }
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = getSafeRedirectPath(searchParams.get('next'))

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=auth_failed`)
  }

  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.auth.exchangeCodeForSession(code)

  if (error || !data.user) {
    return NextResponse.redirect(`${origin}/login?error=auth_failed`)
  }

  const admin = createSupabaseAdminClient()
  const { data: existing } = await admin
    .from('users')
    .select('id')
    .eq('id', data.user.id)
    .maybeSingle()

  if (!existing) {
    // New OAuth user — derive username and grab Google avatar
    const email = data.user.email ?? ''
    const base = email
      .split('@')[0]
      .replace(/[^a-z0-9_]/gi, '_')
      .toLowerCase()
      .slice(0, 20)
    const username = base || `user_${data.user.id.slice(0, 8)}`
    const avatarUrl = data.user.user_metadata?.avatar_url ?? null

    const { error: err } = await admin
      .from('users')
      .insert({ id: data.user.id, username, avatar_url: avatarUrl })

    if (err) {
      await admin
        .from('users')
        .insert({ id: data.user.id, username: `user_${data.user.id.slice(0, 8)}`, avatar_url: avatarUrl })
    }

    // Send new OAuth users to profile setup to pick a proper username
    return NextResponse.redirect(`${origin}/setup-profile`)
  }

  return NextResponse.redirect(new URL(next, origin))
}
