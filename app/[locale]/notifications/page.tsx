import { redirect } from 'next/navigation'
import { createSupabaseServerClient } from '@/lib/supabase-server'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import { localizedAlternates } from '@/lib/i18n/metadata'
import NotificationsList from '@/components/NotificationsList'
import type { Metadata } from 'next'

export const dynamic = 'force-dynamic'

export async function generateMetadata(
  { params }: { params: Promise<{ locale: string }> }
): Promise<Metadata> {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const dict = await getDictionary(locale)
  return {
    title: dict.pages.notifications.title,
    alternates: localizedAlternates('/notifications', locale),
    robots: { index: false, follow: false },
  }
}

export default async function NotificationsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: rawLocale } = await params
  const dict = await getDictionary(hasLocale(rawLocale) ? rawLocale : defaultLocale)
  const n = dict.pages.notifications

  const authClient = await createSupabaseServerClient()
  const { data: { user } } = await authClient.auth.getUser()
  if (!user) redirect('/login?next=/notifications')

  return (
    <div className="container" style={{ padding: '40px 20px', maxWidth: '600px' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '22px', fontWeight: 700, color: '#eee8dc', marginBottom: '20px' }}>
        {n.title}
      </h1>
      <div style={{ border: '1px solid #2e2e2e', borderRadius: '8px', overflow: 'hidden' }}>
        <NotificationsList userId={user.id} t={n} />
      </div>
    </div>
  )
}
