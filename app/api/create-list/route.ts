import { NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase-server'
import { rateLimit, tooManyRequests } from '@/lib/rate-limit'

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!rateLimit(`create-list:${session.user.id}`, 10, 10 * 60_000)) {
    return tooManyRequests()
  }

  const { name, description, is_public } = await request.json()

  if (!name?.trim() || typeof name !== 'string') {
    return NextResponse.json({ error: 'name required' }, { status: 400 })
  }
  if (name.trim().length > 100) {
    return NextResponse.json({ error: 'Name must be at most 100 characters' }, { status: 400 })
  }
  if (description && (typeof description !== 'string' || description.trim().length > 500)) {
    return NextResponse.json({ error: 'Description must be at most 500 characters' }, { status: 400 })
  }

  const { data, error } = await supabase
    .from('user_lists')
    .insert({
      user_id: session.user.id,
      name: name.trim(),
      description: description?.trim() || null,
      is_public: is_public !== false,
    })
    .select('id')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ id: data.id })
}
