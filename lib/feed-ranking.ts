import type { FeedItem, FeedPageResult } from './feed-types'

export type FeedOrdering = 'chronological' | 'discover'

function newestFirst(a: FeedItem, b: FeedItem): number {
  return b.at.localeCompare(a.at)
    || (b.likes ?? 0) - (a.likes ?? 0)
    || a.key.localeCompare(b.key)
}

function bucket(item: FeedItem): 'match' | 'general' {
  return item.match ? 'match' : 'general'
}

function consecutiveAuthorCount(items: FeedItem[], userId: string): number {
  let count = 0
  for (let index = items.length - 1; index >= 0; index--) {
    if (items[index].user.id !== userId) break
    count++
  }
  return count
}

/**
 * Deterministically interleaves match-related and general posts inside an
 * already selected chronological page. Ranking never reaches outside the page
 * window, so cursor pagination cannot skip a newer candidate.
 */
export function diversifyFeedWindow(window: readonly FeedItem[]): FeedItem[] {
  const remaining = [...window]
  const output: FeedItem[] = []
  let preferred: 'match' | 'general' = remaining[0] ? bucket(remaining[0]) : 'match'

  while (remaining.length > 0) {
    let index = remaining.findIndex(item =>
      bucket(item) === preferred
      && consecutiveAuthorCount(output, item.user.id) < 2
    )
    if (index < 0) {
      index = remaining.findIndex(item =>
        bucket(item) !== preferred
        && consecutiveAuthorCount(output, item.user.id) < 2
      )
    }
    if (index < 0) index = remaining.findIndex(item => bucket(item) === preferred)
    if (index < 0) index = 0

    const [selected] = remaining.splice(index, 1)
    output.push(selected)
    preferred = bucket(selected) === 'match' ? 'general' : 'match'
  }

  return output
}

/**
 * Selects the next chronological window first, then optionally diversifies its
 * display order. The cursor always points to the oldest item in the selected
 * window, not the last ranked item.
 */
export function buildFeedPage(
  items: readonly FeedItem[],
  ordering: FeedOrdering,
  pageSize = 20
): FeedPageResult {
  const chronologicalWindow = [...items].sort(newestFirst).slice(0, pageSize)
  const nextCursor = chronologicalWindow.length === pageSize
    ? chronologicalWindow[chronologicalWindow.length - 1].at
    : null

  return {
    items: ordering === 'discover'
      ? diversifyFeedWindow(chronologicalWindow)
      : chronologicalWindow,
    nextCursor,
  }
}
