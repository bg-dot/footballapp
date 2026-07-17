import type { Metadata } from 'next'
import { defaultLocale, hasLocale } from '@/lib/i18n/config'
import { localizedAlternates } from '@/lib/i18n/metadata'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  const currentLocale = hasLocale(locale) ? locale : defaultLocale
  return { alternates: localizedAlternates('/terms', currentLocale), title: currentLocale === 'tr' ? 'Kullanım Koşulları — 90X' : 'Terms — 90X' }
}

export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params
  const tr = (hasLocale(rawLocale) ? rawLocale : defaultLocale) === 'tr'
  return (
    <div className="about-content" style={{ padding: '48px 2rem 80px' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: 28, fontWeight: 700, color: '#eee8dc', marginBottom: 16 }}>{tr ? 'Kullanım Koşulları' : 'Terms of Use'}</h1>
      <div style={{ fontSize: 15, color: '#b6b0a4', lineHeight: 1.8, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p>{tr ? '90X’i kullanarak hesabını güvende tutmayı; yalnızca paylaşma hakkına sahip olduğun içerikleri yayımlamayı; diğer üyelere spam, taciz veya kötüye kullanım yöneltmemeyi kabul edersin.' : 'By using 90X, you agree to keep your account secure, post content you have the right to share, and not spam, harass or abuse other members.'}</p>
        <p>{tr ? 'Maç verileri kişisel ve ticari olmayan kullanım içindir. Bu koşulları ihlal eden içerikleri kaldırabilir veya hesapları askıya alabiliriz.' : 'Match data is for personal, non-commercial use. We may remove content or suspend accounts that violate these terms.'}</p>
        <p>{tr ? 'Şifreli mesajlar dahil hiçbir özelliği yasa dışı, tehditkâr veya zararlı faaliyetler için kullanamazsın.' : 'You may not use any feature, including encrypted messaging, for unlawful, threatening or harmful activity.'}</p>
      </div>
    </div>
  )
}
