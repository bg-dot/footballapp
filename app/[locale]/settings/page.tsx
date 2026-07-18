import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import SettingsClient from './SettingsClient'

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: rawLocale } = await params
  const dict = await getDictionary(hasLocale(rawLocale) ? rawLocale : defaultLocale)
  const m = dict.pages.moderation
  return (
    <SettingsClient
      t={dict.pages.settings}
      blockedUsersT={{ title: m.blockedUsersTitle, empty: m.blockedUsersEmpty, unblock: m.unblock }}
    />
  )
}
