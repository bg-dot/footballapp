import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import { NextRequest, NextResponse } from 'next/server'
import { rateLimit, tooManyRequests } from '@/lib/rate-limit'

const MAX_SIZE = 2 * 1024 * 1024 // 2MB

// Extension is derived from the verified MIME type, never from the filename —
// otherwise users could upload .html/.svg to a public bucket
const ALLOWED_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export async function POST(req: NextRequest) {
  const serverClient = await createSupabaseServerClient()
  const { data: { session } } = await serverClient.auth.getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  if (!rateLimit(`avatar:${session.user.id}`, 5, 15 * 60_000)) {
    return tooManyRequests('Too many upload attempts. Try again later.')
  }

  const formData = await req.formData()
  const file = formData.get('file') as File | null
  if (!file) return NextResponse.json({ error: 'No file' }, { status: 400 })

  const ext = ALLOWED_TYPES[file.type]
  if (!ext) {
    return NextResponse.json({ error: 'Only JPEG, PNG or WebP images are allowed' }, { status: 400 })
  }
  if (file.size > MAX_SIZE) {
    return NextResponse.json({ error: 'Image must be smaller than 2MB' }, { status: 400 })
  }

  const path = `${session.user.id}/avatar.${ext}`
  const bytes = await file.arrayBuffer()
  const buffer = Buffer.from(bytes)

  const admin = createSupabaseAdminClient()
  const { error } = await admin.storage
    .from('avatars')
    .upload(path, buffer, {
      contentType: file.type,
      upsert: true,
    })

  if (error) {
    // Log the real cause server-side; never leak storage internals to the user
    console.error('avatar upload failed:', error.message)
    return NextResponse.json(
      { error: "We couldn't upload your photo right now. Please try again." },
      { status: 500 }
    )
  }

  const { data: { publicUrl } } = admin.storage.from('avatars').getPublicUrl(path)
  return NextResponse.json({ url: publicUrl + '?t=' + Date.now() })
}
