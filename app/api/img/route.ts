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

  // Follow redirects manually so every hop is re-validated against the
  // protocol + host allowlist — with `redirect: 'follow'` an allowed CDN
  // could 3xx to an internal address and bypass the check entirely.
  let upstream: Response
  try {
    let current = parsed
    let hops = 0
    for (;;) {
      upstream = await fetch(current.toString(), {
        headers: { 'User-Agent': '90x-image-proxy' },
        redirect: 'manual',
        // images are stable; let the platform cache them
        next: { revalidate: 86400 },
      })
      if (upstream.status < 300 || upstream.status >= 400) break
      const location = upstream.headers.get('location')
      if (!location || ++hops > 2) {
        return NextResponse.json({ error: 'too many redirects' }, { status: 400 })
      }
      current = new URL(location, current)
      if (current.protocol !== 'https:' || !isAllowedHost(current.hostname)) {
        return NextResponse.json({ error: 'redirect target not allowed' }, { status: 400 })
      }
    }
  } catch {
    return NextResponse.json({ error: 'fetch failed' }, { status: 502 })
  }

  const contentType = upstream.headers.get('content-type') ?? ''
  if (!upstream.ok || !contentType.startsWith('image/')) {
    return NextResponse.json({ error: 'not an image' }, { status: 400 })
  }

  // Reject oversized images up front when the CDN declares a length
  const declaredLength = Number(upstream.headers.get('content-length') ?? 0)
  if (declaredLength > MAX_BYTES) {
    return NextResponse.json({ error: 'image too large' }, { status: 400 })
  }

  // Stream the body through instead of buffering the whole image in memory
  // (a logo request should never hold 5MB per invocation). The size cap is
  // enforced mid-stream for upstreams that don't send Content-Length.
  let streamed = 0
  const capped = upstream.body?.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        streamed += chunk.byteLength
        if (streamed > MAX_BYTES) {
          controller.error(new Error('image too large'))
          return
        }
        controller.enqueue(chunk)
      },
    })
  )

  return new NextResponse(capped ?? null, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400, immutable',
      'Access-Control-Allow-Origin': '*',
    },
  })
}
