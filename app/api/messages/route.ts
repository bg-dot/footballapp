import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import { rateLimit, tooManyRequests } from '@/lib/rate-limit'
import { parseMessageEnvelope } from '@/lib/message-envelope'

const MAX_REQUEST_BYTES = 12_000

export async function POST(request: NextRequest) {
  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: 'Invalid encrypted envelope', code: 'invalid_message' }, { status: 413 })
  }

  const authClient = await createSupabaseServerClient()
  const { data: { user } } = await authClient.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'Authentication required', code: 'unauthorized' }, { status: 401 })
  }
  if (!(await rateLimit(`message-send:${user.id}`, 20, 60_000))) {
    return tooManyRequests()
  }

  let input: unknown
  try {
    input = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid encrypted envelope', code: 'invalid_message' }, { status: 400 })
  }
  const envelope = parseMessageEnvelope(input)
  if (!envelope || envelope.recipientId === user.id) {
    return NextResponse.json({ error: 'Invalid encrypted envelope', code: 'invalid_message' }, { status: 400 })
  }

  const supabase = createSupabaseAdminClient()
  const [
    { data: recipient, error: recipientError },
    { data: devices, error: devicesError },
  ] = await Promise.all([
    supabase
      .from('users')
      .select('id')
      .eq('id', envelope.recipientId)
      .eq('is_test', false)
      .maybeSingle(),
    supabase
      .from('message_devices')
      .select('id,user_id')
      .in('id', [envelope.senderDeviceId, envelope.recipientDeviceId]),
  ])

  if (recipientError || devicesError) {
    console.error('[messages] admission lookup failed:', recipientError?.code ?? devicesError?.code)
    return NextResponse.json(
      { error: 'Unable to send message', code: 'message_service_error' },
      { status: 500 }
    )
  }

  const deviceOwners = new Map((devices ?? []).map(device => [device.id, device.user_id]))
  if (
    !recipient
    || deviceOwners.get(envelope.senderDeviceId) !== user.id
    || deviceOwners.get(envelope.recipientDeviceId) !== envelope.recipientId
  ) {
    return NextResponse.json({ error: 'Message is not allowed', code: 'message_not_allowed' }, { status: 403 })
  }

  const { error } = await supabase.from('direct_messages').insert({
    id: envelope.id,
    sender_id: user.id,
    recipient_id: envelope.recipientId,
    sender_device_id: envelope.senderDeviceId,
    recipient_device_id: envelope.recipientDeviceId,
    ciphertext: envelope.ciphertext,
    iv: envelope.iv,
  })

  if (error) {
    const rateLimited = error.message.includes('rate limit')
    const forbidden =
      error.message.includes('recipient does not accept')
      || error.message.includes('message device')
    console.error('[messages] encrypted insert rejected:', error.code)

    if (rateLimited) {
      return NextResponse.json(
        { error: 'Too many messages', code: 'rate_limited' },
        { status: 429 }
      )
    }
    if (forbidden) {
      return NextResponse.json(
        { error: 'Message is not allowed', code: 'message_not_allowed' },
        { status: 403 }
      )
    }
    return NextResponse.json(
      { error: 'Unable to send message', code: 'message_service_error' },
      { status: 500 }
    )
  }

  return NextResponse.json({ ok: true }, {
    status: 201,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
