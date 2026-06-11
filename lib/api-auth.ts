import { NextResponse } from 'next/server'
import { Session, SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseServerClient } from './supabase-server'
import { rateLimit, tooManyRequests } from './rate-limit'

type AuthOk = { supabase: SupabaseClient; session: Session }
type AuthFail = { error: NextResponse }

/**
 * Shared guard for authenticated API routes: resolves the session and applies
 * a per-user rate limit in one call.
 *
 *   const auth = await requireUser('toggle')
 *   if ('error' in auth) return auth.error
 *   const { supabase, session } = auth
 */
export async function requireUser(
  rateKey?: string,
  limit = 60,
  windowMs = 60_000
): Promise<AuthOk | AuthFail> {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }
  if (rateKey && !rateLimit(`${rateKey}:${session.user.id}`, limit, windowMs)) {
    return { error: tooManyRequests() }
  }
  return { supabase, session }
}
