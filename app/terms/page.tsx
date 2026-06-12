export const metadata = { title: 'Terms — 90X' }

export default function TermsPage() {
  return (
    <div className="about-content" style={{ padding: '48px 2rem 80px' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '28px', fontWeight: 700, color: '#eee8dc', marginBottom: '16px' }}>
        Terms of Use
      </h1>
      <div style={{ fontSize: '15px', color: '#b6b0a4', lineHeight: 1.8, display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <p>
          By using 90X you agree to keep your account secure, to post reviews and
          comments that are your own, and not to abuse, spam or harass other members.
        </p>
        <p>
          Match data is provided for personal, non-commercial use. We may remove
          content or suspend accounts that violate these terms.
        </p>
      </div>
    </div>
  )
}
