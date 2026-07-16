import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import '../globals.css'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import PageBanner from '@/components/PageBanner'
import { Analytics } from '@vercel/analytics/next'
import { siteUrl, SITE_NAME } from '@/lib/site'
import { locales, hasLocale, localeHref, type Locale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import { localizedAlternates } from '@/lib/i18n/metadata'
import { I18nProvider } from '@/lib/i18n/client'

export function generateStaticParams() {
  return locales.map(locale => ({ locale }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(locale)) return {}
  const dict = await getDictionary(locale)

  return {
    // Absolute base for every relative OG/canonical URL below and in child pages
    metadataBase: new URL(siteUrl()),
    title: {
      default: dict.meta.siteTitle,
      // Child pages set just their own part: "Arsenal 2–1 Spurs" → "Arsenal 2–1 Spurs | 90X"
      template: `%s | ${SITE_NAME}`,
    },
    description: dict.meta.siteDescription,
    alternates: localizedAlternates('/', locale),
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      title: dict.meta.siteTitle,
      description: dict.meta.siteDescription,
      url: localeHref(locale, '/'),
      locale: locale === 'tr' ? 'tr_TR' : 'en_GB',
    },
    twitter: {
      card: 'summary_large_image',
      title: dict.meta.siteTitle,
      description: dict.meta.siteDescription,
    },
  }
}

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  // Proxy only ever rewrites to en/tr, but guard against direct hits
  if (!hasLocale(locale)) notFound()
  const dict = await getDictionary(locale as Locale)

  return (
    <html lang={locale}>
      <body className="bg-[#14181c]" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <I18nProvider
          locale={locale as Locale}
          messages={{ nav: dict.nav, footer: dict.footer, common: dict.common, search: dict.search }}
        >
          <Navbar />
          <main style={{ flex: 1, paddingTop: '52px' }}>
            <PageBanner />
            {children}
          </main>
          <Footer />
        </I18nProvider>
        <Analytics />
      </body>
    </html>
  )
}
