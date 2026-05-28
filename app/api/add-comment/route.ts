import { NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase-server'

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { match_id, body } = await request.json()

  if (!match_id || !body?.trim()) {
    return NextResponse.json({ error: 'match_id and body required' }, { status: 400 })
  }

  const { data, error } = await supabase
    .from('comments')
    .insert({
      match_id,
      user_id: session.user.id,
      body: body.trim(),
      likes_count: 0,
    })
    .select('id, body, created_at, likes_count')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ comment: data })
}
