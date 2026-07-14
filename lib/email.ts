import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { siteUrl } from '@/lib/site'

// Transactional email via Resend's plain HTTPS API (no SDK dependency).
// Fully env-gated: without RESEND_API_KEY every send is a logged no-op, so
// the code ships before the account exists.
//
// Server-side only (cron routes) — uses the admin client.

export type EmailType = 'weekly_digest' | 'streak_reminder' | 'welcome'

// Resend free tier: 100/day. Leave headroom for retries/manual tests.
const DAILY_SEND_BUDGET = 90

const PREF_COLUMN: Record<EmailType, 'weekly_digest' | 'streak_reminders' | null> = {
  weekly_digest: 'weekly_digest',
  streak_reminder: 'streak_reminders',
  welcome: null, // transactional — not preference-gated
}

type SendResult = 'sent' | 'skipped_prefs' | 'skipped_dedupe' | 'skipped_budget' | 'skipped_no_key' | 'failed'

async function getOrCreatePrefs(userId: string) {
  const supabase = createSupabaseAdminClient()
  const { data } = await supabase
    .from('email_preferences')
    .select('weekly_digest, streak_reminders, product_updates, unsubscribe_token')
    .eq('user_id', userId)
    .maybeSingle()
  if (data) return data

  const { data: created } = await supabase
    .from('email_preferences')
    .insert({ user_id: userId })
    .select('weekly_digest, streak_reminders, product_updates, unsubscribe_token')
    .single()
  return created
}

/** Sends one email respecting prefs, per-day dedupe and the daily budget. */
export async function sendEmail(opts: {
  userId: string
  to: string
  type: EmailType
  subject: string
  html: string
}): Promise<SendResult> {
  const supabase = createSupabaseAdminClient()

  const prefs = await getOrCreatePrefs(opts.userId)
  const prefColumn = PREF_COLUMN[opts.type]
  if (prefColumn && prefs && prefs[prefColumn] === false) return 'skipped_prefs'

  const dayStart = new Date().toISOString().slice(0, 10) + 'T00:00:00Z'

  // Never send the same type to the same user twice in a day
  const { count: alreadySent } = await supabase
    .from('email_log')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', opts.userId)
    .eq('type', opts.type)
    .gte('sent_at', dayStart)
  if (alreadySent && alreadySent > 0) return 'skipped_dedupe'

  // Respect the provider's daily cap
  const { count: sentToday } = await supabase
    .from('email_log')
    .select('id', { count: 'exact', head: true })
    .gte('sent_at', dayStart)
  if ((sentToday ?? 0) >= DAILY_SEND_BUDGET) return 'skipped_budget'

  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.EMAIL_FROM ?? '90X <onboarding@resend.dev>'
  if (!apiKey) {
    console.log(`[email] no RESEND_API_KEY — would send ${opts.type} to user ${opts.userId}`)
    return 'skipped_no_key'
  }

  const unsubscribeUrl = prefs?.unsubscribe_token
    ? `${siteUrl()}/api/email/unsubscribe?token=${prefs.unsubscribe_token}&type=${opts.type}`
    : null
  const html = unsubscribeUrl
    ? `${opts.html}<p style="font-size:11px;color:#8a8278;margin-top:24px">` +
      `<a href="${unsubscribeUrl}" style="color:#8a8278">Unsubscribe from these emails</a></p>`
    : opts.html

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to: opts.to, subject: opts.subject, html }),
    })
    if (!res.ok) {
      console.error(`[email] resend ${res.status}: ${await res.text()}`)
      return 'failed'
    }
  } catch (err) {
    console.error('[email] send failed:', err)
    return 'failed'
  }

  await supabase.from('email_log').insert({ user_id: opts.userId, type: opts.type })
  return 'sent'
}
