import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

export async function POST(request: Request) {
  const auth = await requireUser('create-list', 10, 10 * 60_000)
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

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

  if (error) {
    console.error('list create failed:', error.message)
    return NextResponse.json({ error: 'Could not create the list. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ id: data.id })
}
