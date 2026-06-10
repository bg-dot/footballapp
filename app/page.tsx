import { Suspense } from 'react'
import HeroSection from '@/components/HeroSection'
import RecentMatchesSection from '@/components/RecentMatchesSection'
import LeaguesSection from '@/components/LeaguesSection'
import FeaturesSection from '@/components/FeaturesSection'
import FeaturedMatches from '@/components/FeaturedMatches'
import YourTeamSection from '@/components/YourTeamSection'

export const revalidate = 300

// Order: value proposition first, iconic/recent matches after it
export default function HomePage() {
  return (
    <>
      <HeroSection />
      <YourTeamSection />
      <FeaturesSection />
      <Suspense fallback={null}>
        <RecentMatchesSection />
      </Suspense>
      <section style={{ background: '#1a1a1a', padding: '48px 0' }}>
        <div className="container">
          <Suspense fallback={null}>
            <FeaturedMatches />
          </Suspense>
        </div>
      </section>
      <LeaguesSection />
    </>
  )
}
