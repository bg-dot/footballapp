import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

export async function POST(req: NextRequest) {
  const auth = await requireUser('mute', 30, 60_000)
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { userId } = await req.json()
  if (!userId || userId === session.user.id) {
    return NextResponse.json({ error: 'Invalid user' }, { status: 400 })
  }

  const muterId = session.user.id

  const { data: existing } = await supabase
    .from('muted_users')
    .select('id')
    .eq('muter_id', muterId)
    .eq('muted_id', userId)
    .maybeSingle()

  if (existing) {
    await supabase.from('muted_users').delete()
      .eq('muter_id', muterId).eq('muted_id', userId)
    return NextResponse.json({ muted: false })
  } else {
    const { error } = await supabase.from('muted_users').insert({ muter_id: muterId, muted_id: userId })
    if (error) {
      console.error('mute insert failed:', error.message)
      return NextResponse.json({ error: 'Could not mute this user. Please try again.' }, { status: 500 })
    }
    return NextResponse.json({ muted: true })
  }
}
