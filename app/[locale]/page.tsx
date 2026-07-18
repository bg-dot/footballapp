import { Suspense } from 'react'
import HeroSection from '@/components/HeroSection'
import RecentMatchesSection from '@/components/RecentMatchesSection'
import LeaguesSection from '@/components/LeaguesSection'
import FeaturesSection from '@/components/FeaturesSection'
import FeaturedMatches from '@/components/FeaturedMatches'
import YourTeamSection from '@/components/YourTeamSection'
import WorldCupBanner from '@/components/WorldCupBanner'
import CommunityEditorial from '@/components/CommunityEditorial'
import PopularThisWeek from '@/components/PopularThisWeek'
import SectionSkeleton from '@/components/SectionSkeleton'
import SectionErrorBoundary from '@/components/SectionErrorBoundary'
import TrackOnMount from '@/components/TrackOnMount'
import FollowingPreview from '@/components/FollowingPreview'
import NextBestAction from '@/components/NextBestAction'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'

export const revalidate = 300

// Order: live activity first (Letterboxd's lesson — the landing page should
// feel alive, not like a brochure), feature-explainer marketing demoted to
// the bottom as the outro for people still scrolling. Uniform for all
// visitors: forking on auth would break ISR (revalidate=300) for no gain.
export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  const resolvedLocale = hasLocale(locale) ? locale : defaultLocale
  const dict = await getDictionary(resolvedLocale)

  return (
    <>
      <TrackOnMount event="landing_viewed" />
      <HeroSection t={dict.home.hero} />
      <SectionErrorBoundary>
        <Suspense fallback={<SectionSkeleton height={56} padding="16px 0" />}>
          <WorldCupBanner />
        </Suspense>
      </SectionErrorBoundary>
      <NextBestAction
        teamLabel={dict.pages.activation.favoriteTeam}
        matchLabel={dict.pages.activation.logMatch}
        dailyLabel={dict.daily.homeWidgetCTA}
        shareLabel={dict.pages.feed.composerPlaceholder}
      />
      <YourTeamSection />
      <FollowingPreview t={dict.home.followingPreview} />
      <SectionErrorBoundary>
        <Suspense fallback={<SectionSkeleton height={200} />}>
          <PopularThisWeek locale={resolvedLocale} t={dict.home.popular} />
        </Suspense>
      </SectionErrorBoundary>
      <SectionErrorBoundary>
        <Suspense fallback={<SectionSkeleton height={180} />}>
          <RecentMatchesSection locale={resolvedLocale} t={dict.home.recent} />
        </Suspense>
      </SectionErrorBoundary>
      <section style={{ background: '#1a1a1a', padding: '28px 0' }}>
        <div className="container">
          <SectionErrorBoundary>
            <Suspense fallback={<SectionSkeleton height={220} padding="0" />}>
              <FeaturedMatches />
            </Suspense>
          </SectionErrorBoundary>
        </div>
      </section>
      <SectionErrorBoundary>
        <Suspense fallback={<SectionSkeleton height={560} />}>
          <CommunityEditorial locale={hasLocale(locale) ? locale : defaultLocale} />
        </Suspense>
      </SectionErrorBoundary>
      <LeaguesSection
        locale={resolvedLocale}
        title={dict.home.leagues.heading}
        seeAll={dict.home.leagues.seeAll}
      />
      <FeaturesSection t={dict.home.features} />
    </>
  )
}
