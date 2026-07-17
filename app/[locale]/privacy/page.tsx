import type { Metadata } from 'next'
import { defaultLocale, hasLocale } from '@/lib/i18n/config'
import { localizedAlternates } from '@/lib/i18n/metadata'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  const currentLocale = hasLocale(locale) ? locale : defaultLocale
  return { alternates: localizedAlternates('/privacy', currentLocale), title: currentLocale === 'tr' ? 'Gizlilik — 90X' : 'Privacy — 90X' }
}

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params
  const tr = (hasLocale(rawLocale) ? rawLocale : defaultLocale) === 'tr'
  return (
    <div className="about-content" style={{ padding: '48px 2rem 80px' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: 28, fontWeight: 700, color: '#eee8dc', marginBottom: 16 }}>{tr ? 'Gizlilik' : 'Privacy'}</h1>
      <div style={{ fontSize: 15, color: '#b6b0a4', lineHeight: 1.8, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p>{tr ? '90X; hesabını çalıştırmak için verdiğin hesap bilgilerini, maç kayıtlarını, puanlarını, yorumlarını ve listelerini saklar. Verilerini satmayız ve reklam amacıyla üçüncü taraflarla paylaşmayız.' : '90X stores the account details, match logs, ratings, reviews and lists you provide to operate the service. We do not sell your data or share it with third parties for advertising.'}</p>
        <p>{tr ? 'Doğrudan mesajların tarayıcında şifrelenir; sunucuda yalnızca şifreli içerik tutulur ve 24 saat sonra otomatik olarak silinir.' : 'Direct messages are encrypted in your browser; only ciphertext is stored on the server and it is automatically deleted after 24 hours.'}</p>
        <p>{tr ? 'Ayarlar bölümünden hesabını istediğin zaman silebilirsin. Bu işlem profilini ve kişisel verilerini sistemlerimizden kaldırır.' : 'You can delete your account at any time from Settings. This removes your profile and personal data from our systems.'}</p>
      </div>
    </div>
  )
}
