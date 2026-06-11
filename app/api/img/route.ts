import { NextRequest, NextResponse } from 'next/server'

// Same-origin image proxy so <canvas> (the ticket) can draw remote logos and
// stadium photos without tainting the canvas / hitting CORS errors.
// Locked down to image responses only, with a size cap, to avoid SSRF abuse.

const MAX_BYTES = 5 * 1024 * 1024

// Allowlist: only image CDNs we actually store logos/photos from. This blocks
// SSRF entirely — arbitrary internal/external hosts can't be fetched.
const ALLOWED_HOST_SUFFIXES = [
  'api-sports.io',
  'football-data.org',
  'supabase.co',
  'supabase.in',
]

function isAllowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return ALLOWED_HOST_SUFFIXES.some(s => host === s || host.endsWith('.' + s))
}

export async function GET(req: NextRequest) {
  const target = req.nextUrl.searchParams.get('url')
  if (!target) {
    return NextResponse.json({ error: 'url required' }, { status: 400 })
  }

  let parsed: URL
  try {
    parsed = new URL(target)
  } catch {
    return NextResponse.json({ error: 'invalid url' }, { status: 400 })
  }
  if (parsed.protocol !== 'https:') {
    return NextResponse.json({ error: 'unsupported protocol' }, { status: 400 })
  }
  if (!isAllowedHost(parsed.hostname)) {
    return NextResponse.json({ error: 'host not allowed' }, { status: 400 })
  }

  let upstream: Response
  try {
    upstream = await fetch(parsed.toString(), {
      headers: { 'User-Agent': '90x-image-proxy' },
      // images are stable; let the platform cache them
      next: { revalidate: 86400 },
    })
  } catch {
    return NextResponse.json({ error: 'fetch failed' }, { status: 502 })
  }

  const contentType = upstream.headers.get('content-type') ?? ''
  if (!upstream.ok || !contentType.startsWith('image/')) {
    return NextResponse.json({ error: 'not an image' }, { status: 400 })
  }

  const buffer = await upstream.arrayBuffer()
  if (buffer.byteLength > MAX_BYTES) {
    return NextResponse.json({ error: 'image too large' }, { status: 400 })
  }

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400, immutable',
      'Access-Control-Allow-Origin': '*',
    },
  })
}
