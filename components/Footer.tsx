'use client'
import Link from './LocaleLink'
import LocaleSwitcher from './LocaleSwitcher'
import { useMessages } from '@/lib/i18n/client'

// Minimal single-row footer: wordmark · nav links · language · copyright.
export default function Footer() {
  const { footer } = useMessages()
  return (
    <footer className="w-full" style={{ background: '#141414', borderTop: '1px solid #2e2e2e', marginTop: '2px', padding: '28px 0' }}>
      <div className="page-content" style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '16px',
        flexWrap: 'wrap',
      }}>
        <Link href="/" style={{ fontFamily: 'Georgia, serif', fontSize: '18px', fontWeight: 700, color: '#e8e0d8' }}>
          90<span style={{ color: '#4caf50' }}>X</span>
        </Link>
        <nav style={{ display: 'flex', gap: '28px', flexWrap: 'wrap', alignItems: 'center' }}>
          <Link href="/about" style={{ color: '#8a8278', fontSize: '14px' }} className="hover:text-white transition-colors">{footer.about}</Link>
          <Link href="/contact" style={{ color: '#8a8278', fontSize: '14px' }} className="hover:text-white transition-colors">{footer.contact}</Link>
          <Link href="/privacy" style={{ color: '#8a8278', fontSize: '14px' }} className="hover:text-white transition-colors">{footer.privacy}</Link>
          <Link href="/terms" style={{ color: '#8a8278', fontSize: '14px' }} className="hover:text-white transition-colors">{footer.terms}</Link>
          <LocaleSwitcher />
        </nav>
        <p style={{ color: '#8a8278', fontSize: '14px' }}>{footer.copyright}</p>
      </div>
    </footer>
  )
}
