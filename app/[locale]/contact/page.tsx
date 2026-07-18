import type { Metadata } from 'next'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'

export async function generateMetadata(
  { params }: { params: Promise<{ locale: string }> }
): Promise<Metadata> {
  const { locale: rawLocale } = await params
  const dict = await getDictionary(hasLocale(rawLocale) ? rawLocale : defaultLocale)
  return { title: dict.pages.contact.metaTitle }
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: rawLocale } = await params
  const dict = await getDictionary(hasLocale(rawLocale) ? rawLocale : defaultLocale)
  const c = dict.pages.contact

  return (
    <div className="about-content" style={{ padding: '48px 2rem 80px' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '28px', fontWeight: 700, color: '#eee8dc', marginBottom: '16px' }}>
        {c.title}
      </h1>
      <div style={{ fontSize: '15px', color: '#b6b0a4', lineHeight: 1.8 }}>
        <p>
          {c.bodyPrefix}
          <a href="mailto:burakgokkaya016@gmail.com" style={{ color: '#4caf50' }}>burakgokkaya016@gmail.com</a>
          {c.bodySuffix}
        </p>
      </div>
    </div>
  )
}
