import { Suspense } from 'react'
import MessagesClient from '@/components/MessagesClient'
import SectionSkeleton from '@/components/SectionSkeleton'

export const dynamic = 'force-dynamic'

export default function MessagesPage() {
  return (
    <Suspense fallback={<SectionSkeleton height={520} />}>
      <MessagesClient />
    </Suspense>
  )
}
