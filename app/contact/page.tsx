export const metadata = { title: 'Contact — 90X' }

export default function ContactPage() {
  return (
    <div className="about-content" style={{ padding: '48px 2rem 80px' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '28px', fontWeight: 700, color: '#eee8dc', marginBottom: '16px' }}>
        Contact
      </h1>
      <div style={{ fontSize: '15px', color: '#b6b0a4', lineHeight: 1.8 }}>
        <p>
          Questions, feedback or a bug to report? Reach us at{' '}
          <a href="mailto:hello@90x.app" style={{ color: '#4caf50' }}>hello@90x.app</a>.
        </p>
      </div>
    </div>
  )
}
