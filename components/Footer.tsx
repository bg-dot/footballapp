export default function Footer() {
  return (
    <footer className="w-full bg-[#14181c] border-t border-[#2c3440] py-24">
      <div className="page-content">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 mb-16">
          <div>
            <h4 className="text-white text-lg mb-5" style={{ fontFamily: 'Georgia, serif' }}>
              90+ <span style={{ color: '#a06840' }}>archive</span>
            </h4>
            <p className="text-[#9ab] text-sm leading-relaxed">
              The social media of the football world. Track, rate, and share your football watching journey.
            </p>
          </div>
          <div>
            <h4 className="text-white font-semibold mb-5">Product</h4>
            <ul className="space-y-3 text-[#9ab] text-sm">
              <li><a href="#" className="hover:text-white transition-colors">Features</a></li>
              <li><a href="#" className="hover:text-white transition-colors">Pro Account</a></li>
              <li><a href="#" className="hover:text-white transition-colors">Apps</a></li>
            </ul>
          </div>
          <div>
            <h4 className="text-white font-semibold mb-5">Community</h4>
            <ul className="space-y-3 text-[#9ab] text-sm">
              <li><a href="#" className="hover:text-white transition-colors">Popular Reviews</a></li>
              <li><a href="#" className="hover:text-white transition-colors">Lists</a></li>
              <li><a href="#" className="hover:text-white transition-colors">Members</a></li>
            </ul>
          </div>
          <div>
            <h4 className="text-white font-semibold mb-5">Company</h4>
            <ul className="space-y-3 text-[#9ab] text-sm">
              <li><a href="#" className="hover:text-white transition-colors">About</a></li>
              <li><a href="#" className="hover:text-white transition-colors">Contact</a></li>
              <li><a href="#" className="hover:text-white transition-colors">Privacy</a></li>
            </ul>
          </div>
        </div>
        <div className="text-center text-[#9ab] text-sm pt-8 border-t border-[#2c3440]">
          <p>© 2026 90+ archive. Track every match.</p>
        </div>
      </div>
    </footer>
  );
}
