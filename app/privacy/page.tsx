export const metadata = { title: 'Privacy — 90X' }

export default function PrivacyPage() {
  return (
    <div className="about-content" style={{ padding: '48px 2rem 80px' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '28px', fontWeight: 700, color: '#eee8dc', marginBottom: '16px' }}>
        Privacy
      </h1>
      <div style={{ fontSize: '15px', color: '#b6b0a4', lineHeight: 1.8, display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <p>
          90X stores the data you give us — your account details, the matches you log,
          your ratings, reviews and lists — to run the service. We don&apos;t sell your
          data or share it with third parties for advertising.
        </p>
        <p>
          You can delete your account at any time from Settings; this removes your
          profile and personal data from our systems.
        </p>
      </div>
    </div>
  )
}
