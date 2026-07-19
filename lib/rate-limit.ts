import { NextResponse } from 'next/server'

// Fixed-window rate limiter.
//
// With UPSTASH_REDIS_REST_URL/TOKEN set, counters live in Redis (shared
// across serverless instances — a real global limit). Without them it falls
// back to the original per-instance in-memory window: fine for local dev,
// and on serverless the effective limit degrades to (limit × instances)
// rather than failing open.

type Bucket = { count: number; resetAt: number }

const buckets = new Map<string, Bucket>()
const MAX_BUCKETS = 10_000

function sweep(now: number) {
  if (buckets.size < MAX_BUCKETS) return
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key)
  }
}

function memoryRateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  sweep(now)

  const bucket = buckets.get(key)
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }
  if (bucket.count >= limit) return false
  bucket.count++
  return true
}

async function redisRateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const url = process.env.UPSTASH_REDIS_REST_URL!
  const token = process.env.UPSTASH_REDIS_REST_TOKEN!
  // Window-aligned key: INCR + first-hit PEXPIRE in one pipeline round-trip
  const windowId = Math.floor(Date.now() / windowMs)
  const redisKey = `rl:${key}:${windowId}`

  const res = await fetch(`${url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify([
      ['INCR', redisKey],
      ['PEXPIRE', redisKey, String(windowMs), 'NX'],
    ]),
    // Redis being slow must not stall the request path
    signal: AbortSignal.timeout(1000),
  })
  if (!res.ok) throw new Error(`upstash ${res.status}`)
  const json = (await res.json()) as { result?: number }[]
  const count = json?.[0]?.result
  if (typeof count !== 'number') throw new Error('upstash bad response')
  return count <= limit
}

/**
 * Returns true if the call is allowed, false if the limit is exceeded.
 * `key` should include the route name and a caller id (user id or IP).
 */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    try {
      return await redisRateLimit(key, limit, windowMs)
    } catch {
      // Redis down/slow: degrade to the local window rather than failing open
      return memoryRateLimit(key, limit, windowMs)
    }
  }
  return memoryRateLimit(key, limit, windowMs)
}

/** Best-effort client IP for unauthenticated endpoints (Vercel sets x-forwarded-for). */
export function clientIp(request: Request): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
}

export function tooManyRequests(message = 'Too many requests, slow down.') {
  return NextResponse.json({ error: message, code: 'rate_limited' }, { status: 429 })
}
