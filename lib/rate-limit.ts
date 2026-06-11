import { NextResponse } from 'next/server'

// Lightweight in-memory fixed-window rate limiter.
//
// Serverless caveat: each instance keeps its own counters, so the effective
// global limit is (limit × instance count). That still stops the cheap abuse
// (spam loops, scripted scraping hitting a warm instance) without adding
// infrastructure. For hard guarantees swap this for Upstash/Redis later.

type Bucket = { count: number; resetAt: number }

const buckets = new Map<string, Bucket>()
const MAX_BUCKETS = 10_000

function sweep(now: number) {
  if (buckets.size < MAX_BUCKETS) return
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key)
  }
}

/**
 * Returns true if the call is allowed, false if the limit is exceeded.
 * `key` should include the route name and a caller id (user id or IP).
 */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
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

/** Best-effort client IP for unauthenticated endpoints (Vercel sets x-forwarded-for). */
export function clientIp(request: Request): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
}

export function tooManyRequests(message = 'Too many requests, slow down.') {
  return NextResponse.json({ error: message }, { status: 429 })
}
