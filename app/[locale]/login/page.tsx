import type { Metadata } from 'next'
import { localizedAlternates } from '@/lib/i18n/metadata'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import LoginClient from './LoginClient'


export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  return {
    title: locale === 'tr' ? 'Giriş yap' : 'Sign in',
    alternates: localizedAlternates('/login', locale),
    robots: { index: false, follow: false },
  }
}

export default async function LoginPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: rawLocale } = await params
  const dict = await getDictionary(hasLocale(rawLocale) ? rawLocale : defaultLocale)
  return <LoginClient labels={dict.pages.login} />
}
