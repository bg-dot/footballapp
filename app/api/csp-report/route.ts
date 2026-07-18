import { NextRequest, NextResponse } from 'next/server'
import { clientIp, rateLimit, tooManyRequests } from '@/lib/rate-limit'

const MAX_REPORT_BYTES = 8_192

// Privacy-preserving CSP telemetry. We intentionally record only the violated
// directive, never document URLs, blocked URLs, referrers, source files, or
// snippets that could contain user data.
export async function POST(request: NextRequest) {
  if (!(await rateLimit(`csp-report:${clientIp(request)}`, 30, 60_000))) {
    return tooManyRequests()
  }

  const raw = await request.text()
  if (raw.length > MAX_REPORT_BYTES) {
    return NextResponse.json({ error: 'Report too large' }, { status: 413 })
  }

  try {
    const body = JSON.parse(raw) as {
      'csp-report'?: {
        'effective-directive'?: unknown
        'violated-directive'?: unknown
      }
    }
    const report = body['csp-report']
    const value = report?.['effective-directive'] ?? report?.['violated-directive']
    if (typeof value === 'string' && /^[a-z-]{1,80}$/.test(value)) {
      console.warn('[csp-report]', value)
    }
  } catch {
    return NextResponse.json({ error: 'Invalid report' }, { status: 400 })
  }

  return new NextResponse(null, { status: 204 })
}
