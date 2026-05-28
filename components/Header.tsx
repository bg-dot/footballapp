export default function Header() {
  return (
    <header className="w-full bg-[#14181c] border-b border-[#2c3440]">
      <div className="max-w-[1400px] mx-auto px-4 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-8">
            <h1 className="text-white text-2xl font-bold">⚽ 90+ <span className="text-[#8b6914]">archive</span></h1>
            <nav className="flex gap-6">
              <a href="#" className="text-[#9ab] text-lg hover:text-white transition-colors">Matches</a>
              <a href="#" className="text-[#9ab] text-lg hover:text-white transition-colors">Leagues</a>
              <a href="#" className="text-[#9ab] text-lg hover:text-white transition-colors">Players</a>
              <a href="#" className="text-[#9ab] text-lg hover:text-white transition-colors">Teams</a>
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <button className="text-[#9ab] hover:text-white transition-colors">Sign In</button>
            <button className="bg-[#00c030] text-white px-4 py-2 rounded hover:bg-[#00e054] transition-colors">Create Account</button>
          </div>
        </div>
      </div>
    </header>
  );
}
