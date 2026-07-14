import { NextResponse } from 'next/server'
import { Session, SupabaseClient, User } from '@supabase/supabase-js'
import { createSupabaseServerClient } from './supabase-server'
import { rateLimit, tooManyRequests } from './rate-limit'

// `session` is kept for backwards compatibility with existing callers that
// read `session.user.id`; new code should prefer `user`.
type AuthOk = { supabase: SupabaseClient; user: User; session: Session }
type AuthFail = { error: NextResponse }

/**
 * Shared guard for authenticated API routes: verifies the caller and applies
 * a per-user rate limit in one call.
 *
 *   const auth = await requireUser('toggle')
 *   if ('error' in auth) return auth.error
 *   const { supabase, user } = auth
 */
export async function requireUser(
  rateKey?: string,
  limit = 60,
  windowMs = 60_000
): Promise<AuthOk | AuthFail> {
  const supabase = await createSupabaseServerClient()
  // getUser() re-validates the JWT against the Auth server; getSession() only
  // decodes the (client-controlled) cookie. Server-side authorization must
  // use getUser() — see the Supabase security advisory.
  const { data: { user }, error } = await supabase.auth.getUser()

  if (error || !user) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }
  if (rateKey && !(await rateLimit(`${rateKey}:${user.id}`, limit, windowMs))) {
    return { error: tooManyRequests() }
  }
  // Preserve the `session.user.id` shape existing routes rely on without a
  // second network round-trip for the full session object.
  return { supabase, user, session: { user } as unknown as Session }
}
