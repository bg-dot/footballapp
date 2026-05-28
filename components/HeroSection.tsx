import Image from "next/image"

export default function HeroSection() {
  return (
    <section className="w-full" style={{ position: 'relative', height: '520px', background: '#14181c' }}>
      {/* Wide landscape image */}
      <Image
        src="/hero-world-cup.jpg"
        alt="Messi vs Mbappe World Cup Final"
        fill
        priority
        className="object-cover"
        style={{ objectPosition: 'center 20%' }}
        sizes="100vw"
      />

      {/* Left-to-right dark gradient so text is readable */}
      <div style={{
        position: 'absolute',
        inset: 0,
        background: 'linear-gradient(to right, rgba(20,24,28,0.92) 0%, rgba(20,24,28,0.75) 40%, rgba(20,24,28,0.25) 75%, rgba(20,24,28,0.1) 100%)',
      }} />

      {/* Bottom fade into page */}
      <div style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: '120px',
        background: 'linear-gradient(to bottom, transparent, #14181c)',
      }} />

      {/* Text content */}
      <div className="page-content" style={{
        position: 'relative',
        zIndex: 10,
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        paddingLeft: '25rem',
      }}>
        <div style={{ maxWidth: '520px' }}>
          <h2 style={{
            fontFamily: 'Georgia, serif',
            fontSize: 'clamp(24px, 3vw, 38px)',
            fontWeight: 700,
            color: '#eee8dc',
            lineHeight: 1.25,
            marginBottom: '20px',
          }}>
            Track matches you've watched. Save those you want to see. Tell your friends what's good.
          </h2>
          <p style={{ fontSize: '15px', color: '#9ab', lineHeight: 1.7, marginBottom: '28px' }}>
            The social media of the football world. Rate matches, write reviews,
            create lists, and build a diary of your football watching journey.
          </p>
          <button style={{
            background: '#00c030',
            color: '#fff',
            fontSize: '15px',
            fontWeight: 600,
            padding: '12px 28px',
            borderRadius: '4px',
            border: 'none',
            cursor: 'pointer',
          }}>
            Get Started — It's Free
          </button>
        </div>
      </div>
    </section>
  )
}
