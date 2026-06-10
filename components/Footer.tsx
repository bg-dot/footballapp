import Link from 'next/link'

export default function Footer() {
  return (
    <footer className="w-full" style={{ background: '#141414', borderTop: '1px solid #2e2e2e', marginTop: '64px', padding: '96px 0' }}>
      <div className="page-content">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 mb-16">
          <div>
            <h4 className="text-lg mb-5" style={{ fontFamily: 'Georgia, serif', color: '#e8e0d8' }}>
              90<span style={{ color: '#c8782a' }}>X</span>
            </h4>
            <p className="text-sm leading-relaxed" style={{ color: '#8a8278' }}>
              Track Football. Share Football. The match diary for football fans.
            </p>
          </div>
          <div>
            <h4 className="font-semibold mb-5" style={{ color: '#e8e0d8' }}>Matches</h4>
            <ul className="space-y-3 text-sm">
              <li><Link href="/matches" style={{ color: '#8a8278' }} className="hover:text-white transition-colors">All matches</Link></li>
              <li><Link href="/leagues" style={{ color: '#8a8278' }} className="hover:text-white transition-colors">Leagues</Link></li>
              <li><Link href="/game" style={{ color: '#8a8278' }} className="hover:text-white transition-colors">Beat the Model</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold mb-5" style={{ color: '#e8e0d8' }}>Community</h4>
            <ul className="space-y-3 text-sm">
              <li><Link href="/feed" style={{ color: '#8a8278' }} className="hover:text-white transition-colors">Activity</Link></li>
              <li><Link href="/members" style={{ color: '#8a8278' }} className="hover:text-white transition-colors">Members</Link></li>
              <li><Link href="/lists" style={{ color: '#8a8278' }} className="hover:text-white transition-colors">Lists</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold mb-5" style={{ color: '#e8e0d8' }}>Account</h4>
            <ul className="space-y-3 text-sm">
              <li><Link href="/signup" style={{ color: '#8a8278' }} className="hover:text-white transition-colors">Create account</Link></li>
              <li><Link href="/login" style={{ color: '#8a8278' }} className="hover:text-white transition-colors">Sign in</Link></li>
              <li><Link href="/settings" style={{ color: '#8a8278' }} className="hover:text-white transition-colors">Settings</Link></li>
            </ul>
          </div>
        </div>
        <div className="text-center text-sm pt-8" style={{ color: '#8a8278', borderTop: '1px solid #2e2e2e' }}>
          <p>© 2026 90X. Track Football. Share Football.</p>
        </div>
      </div>
    </footer>
  )
}
