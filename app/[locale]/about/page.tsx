import type { Metadata } from 'next'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'

export async function generateMetadata(
  { params }: { params: Promise<{ locale: string }> }
): Promise<Metadata> {
  const { locale: rawLocale } = await params
  const dict = await getDictionary(hasLocale(rawLocale) ? rawLocale : defaultLocale)
  return { title: dict.pages.about.metaTitle }
}

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: rawLocale } = await params
  const dict = await getDictionary(hasLocale(rawLocale) ? rawLocale : defaultLocale)
  const a = dict.pages.about

  return (
    <div className="about-content" style={{ padding: '48px 2rem 80px' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '28px', fontWeight: 700, color: '#eee8dc', marginBottom: '16px' }}>
        {a.title}
      </h1>
      <div style={{ fontSize: '15px', color: '#b6b0a4', lineHeight: 1.8, display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <p>{a.p1}</p>
        <p>{a.p2}</p>
        <p>{a.p3}</p>
      </div>
    </div>
  )
}
