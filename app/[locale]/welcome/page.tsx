import type { Metadata } from 'next'
import Link from '@/components/LocaleLink'
import { redirect } from 'next/navigation'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import FollowSuggestions, { getFollowSuggestions } from '@/components/FollowSuggestions'
import QuickLogButton from '@/components/QuickLogButton'

export const metadata: Metadata = {
  title: 'Welcome',
  robots: { index: false, follow: false },
}

// Post-signup onboarding: give a brand-new account a non-empty feed (follow
// suggestions) and their first logged match in under a minute.
export default async function WelcomePage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const dict = await getDictionary(locale)
  const w = dict.pages.welcome
  const authClient = await createSupabaseServerClient()
  const { data: { user: authUser } } = await authClient.auth.getUser()
  if (!authUser) redirect('/login?next=/welcome')

  const admin = createSupabaseAdminClient()
  const { data: me } = await admin
    .from('users')
    .select('username, favorite_team_id, favorite_team:teams(id, name, logo_url)')
    .eq('id', authUser.id)
    .maybeSingle()

  const favoriteTeam = (me?.favorite_team ?? null) as
    | { id: string; name: string; logo_url: string | null }
    | null

  // Favorite team's most recent finished match — the "log your first match" candidate
  let firstMatch: {
    id: string
    home: string
    away: string
    home_score: number | null
    away_score: number | null
    kickoff_at: string
  } | null = null
  if (favoriteTeam) {
    const { data } = await admin
      .from('matches')
      .select(`
        id, home_score, away_score, kickoff_at,
        home_team:teams!matches_home_team_id_fkey(name),
        away_team:teams!matches_away_team_id_fkey(name)
      `)
      .or(`home_team_id.eq.${favoriteTeam.id},away_team_id.eq.${favoriteTeam.id}`)
      .eq('status', 'finished')
      .order('kickoff_at', { ascending: false })
      .limit(1)
    const m = (data?.[0] ?? null) as Record<string, unknown> | null
    if (m) {
      firstMatch = {
        id: m.id as string,
        home: (m.home_team as { name?: string })?.name ?? 'Home',
        away: (m.away_team as { name?: string })?.name ?? 'Away',
        home_score: m.home_score as number | null,
        away_score: m.away_score as number | null,
        kickoff_at: m.kickoff_at as string,
      }
    }
  }

  const suggestions = await getFollowSuggestions(authUser.id, favoriteTeam?.id ?? null, 6, locale)

  return (
    <div className="container" style={{ padding: '48px 20px', maxWidth: '640px' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '28px', fontWeight: 700, color: '#eee8dc', marginBottom: '8px' }}>
        {w.title}{me?.username ? `, @${me.username}` : ''} 👋
      </h1>
      <p style={{ fontSize: '14px', color: '#8a8278', marginBottom: '36px' }}>
        {w.sub}
      </p>

      {firstMatch && (
        <section style={{ marginBottom: '36px' }}>
          <h2 style={{ fontFamily: 'Georgia, serif', fontSize: '17px', fontWeight: 700, color: '#eee8dc', marginBottom: '12px' }}>
            {w.logFirst}
          </h2>
          <div style={{
            display: 'flex', alignItems: 'center', gap: '14px',
            background: '#1e1e1e', border: '1px solid #2e2e2e', borderRadius: '6px',
            padding: '14px 16px',
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Link href={`/match/${firstMatch.id}`} style={{ fontSize: '15px', fontWeight: 700, color: '#eee8dc' }}>
                {firstMatch.home}{' '}
                {firstMatch.home_score !== null ? `${firstMatch.home_score} – ${firstMatch.away_score}` : 'vs'}{' '}
                {firstMatch.away}
              </Link>
              <div style={{ fontSize: '12px', color: '#6a6460', marginTop: '2px' }}>
                {favoriteTeam?.name}{w.latestResult} ·{' '}
                {new Date(firstMatch.kickoff_at).toLocaleDateString(locale === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'short' })}
              </div>
            </div>
            <QuickLogButton matchId={firstMatch.id} labels={w} />
          </div>
        </section>
      )}

      {suggestions.length > 0 && (
        <section style={{ marginBottom: '36px' }}>
          <h2 style={{ fontFamily: 'Georgia, serif', fontSize: '17px', fontWeight: 700, color: '#eee8dc', marginBottom: '12px' }}>
            {w.peopleToFollow}
          </h2>
          <FollowSuggestions users={suggestions} />
        </section>
      )}

      {!firstMatch && suggestions.length === 0 && (
        <p style={{ fontSize: '14px', color: '#8a8278', marginBottom: '36px' }}>
          {w.pickTeamPrefix}
          <Link href="/settings" style={{ color: '#c8782a' }}>{w.pickTeamLink}</Link>
          {w.pickTeamSuffix}
        </p>
      )}

      <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
        <Link
          href="/feed"
          style={{
            background: '#c8782a', color: '#1a1a1a', borderRadius: '4px',
            padding: '10px 22px', fontSize: '14px', fontWeight: 700,
          }}
        >
          {w.goFeed}
        </Link>
        <Link href="/" style={{ fontSize: '13px', color: '#8a8278' }}>
          {w.skip}
        </Link>
      </div>
    </div>
  )
}
