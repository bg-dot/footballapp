import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { rateLimit, clientIp, tooManyRequests } from '@/lib/rate-limit'

// One-click unsubscribe from email links. Token-authenticated (the link works
// without a login), so it must never leak whether a token exists beyond the
// generic responses here.
export async function GET(req: NextRequest) {
  if (!(await rateLimit(`unsub:${clientIp(req)}`, 10, 60_000))) return tooManyRequests()

  const token = req.nextUrl.searchParams.get('token')
  const type = req.nextUrl.searchParams.get('type')

  // uuid shape check before it touches the DB
  if (!token || !/^[0-9a-f-]{36}$/i.test(token)) {
    return NextResponse.json({ error: 'Invalid link' }, { status: 400 })
  }

  const column =
    type === 'streak_reminder' ? 'streak_reminders'
    : type === 'weekly_digest' ? 'weekly_digest'
    : null

  const supabase = createSupabaseAdminClient()
  const updates: Record<string, boolean> = column
    ? { [column]: false }
    // No/unknown type: opt out of everything preference-gated
    : { weekly_digest: false, streak_reminders: false, product_updates: false }

  const { data, error } = await supabase
    .from('email_preferences')
    .update(updates)
    .eq('unsubscribe_token', token)
    .select('user_id')

  if (error || !data || data.length === 0) {
    return NextResponse.json({ error: 'Invalid link' }, { status: 400 })
  }

  // Plain confirmation page — the reader may not be logged in
  return new NextResponse(
    `<!doctype html><meta charset="utf-8"><title>Unsubscribed — 90X</title>
<body style="background:#14181c;color:#eee8dc;font-family:Georgia,serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0">
<div style="text-align:center;padding:24px">
  <div style="font-size:28px;font-weight:700;margin-bottom:16px">90<span style="color:#e8112d">X</span></div>
  <p style="font-size:16px">You're unsubscribed. You can turn emails back on any time in <a href="/settings" style="color:#c8782a">settings</a>.</p>
</div>`,
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  )
}
