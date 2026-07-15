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
          <a href="mailto:burakgokkaya016@gmail.com" style={{ color: '#4caf50' }}>burakgokkaya016@gmail.com</a>.
        </p>
      </div>
    </div>
  )
}
