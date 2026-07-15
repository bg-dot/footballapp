import { Suspense } from 'react'
import HeroSection from '@/components/HeroSection'
import RecentMatchesSection from '@/components/RecentMatchesSection'
import LeaguesSection from '@/components/LeaguesSection'
import FeaturesSection from '@/components/FeaturesSection'
import FeaturedMatches from '@/components/FeaturedMatches'
import YourTeamSection from '@/components/YourTeamSection'
import WorldCupBanner from '@/components/WorldCupBanner'
import RecentReviewsSection from '@/components/RecentReviewsSection'
import SectionSkeleton from '@/components/SectionSkeleton'
import SectionErrorBoundary from '@/components/SectionErrorBoundary'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'

export const revalidate = 300

// Order: value proposition first, iconic/recent matches after it
export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  const dict = await getDictionary(hasLocale(locale) ? locale : defaultLocale)

  return (
    <>
      <HeroSection t={dict.home.hero} />
      <SectionErrorBoundary>
        <Suspense fallback={<SectionSkeleton height={56} padding="16px 0" />}>
          <WorldCupBanner />
        </Suspense>
      </SectionErrorBoundary>
      <YourTeamSection />
      <FeaturesSection t={dict.home.features} />
      <LeaguesSection />
      <SectionErrorBoundary>
        <Suspense fallback={<SectionSkeleton height={180} />}>
          <RecentMatchesSection />
        </Suspense>
      </SectionErrorBoundary>
      <section style={{ background: '#1a1a1a', padding: '48px 0' }}>
        <div className="container">
          <SectionErrorBoundary>
            <Suspense fallback={<SectionSkeleton height={220} padding="0" />}>
              <FeaturedMatches />
            </Suspense>
          </SectionErrorBoundary>
        </div>
      </section>
      <SectionErrorBoundary>
        <Suspense fallback={<SectionSkeleton height={240} />}>
          <RecentReviewsSection />
        </Suspense>
      </SectionErrorBoundary>
    </>
  )
}
