import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

const MAX_SIZE = 2 * 1024 * 1024 // 2MB

// Extension is derived from the verified MIME type, never from the filename —
// otherwise users could upload .html/.svg to a public bucket
const ALLOWED_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export async function POST(req: NextRequest) {
  const auth = await requireUser('avatar', 5, 15 * 60_000)
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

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

  // Magic-byte check — file.type is a client-controlled header; verify the
  // bytes actually are the declared image format (defense in depth: the
  // bucket already serves a forced image/* content type).
  const sniffOk =
    (file.type === 'image/jpeg' && buffer.length > 2 && buffer[0] === 0xff && buffer[1] === 0xd8) ||
    (file.type === 'image/png' && buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ||
    (file.type === 'image/webp' && buffer.length > 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP')
  if (!sniffOk) {
    return NextResponse.json({ error: 'File content does not match its image type' }, { status: 400 })
  }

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
