import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'

// Shared guard for cron-invoked routes (.github/workflows/notify.yml).
// Requests must carry `Authorization: Bearer $CRON_SECRET`. With no secret
// configured the routes are disabled outright — never open.
export function requireCronSecret(req: NextRequest): NextResponse | null {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'Cron disabled (no CRON_SECRET set)' }, { status: 503 })
  }
  const header = req.headers.get('authorization') ?? ''
  const expected = Buffer.from(`Bearer ${secret}`)
  const provided = Buffer.from(header)
  const match = expected.length === provided.length && timingSafeEqual(expected, provided)
  if (!match) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  return null
}
