import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import LoginClient from './LoginClient'

export default async function LoginPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: rawLocale } = await params
  const dict = await getDictionary(hasLocale(rawLocale) ? rawLocale : defaultLocale)
  return <LoginClient labels={dict.pages.login} />
}
