import assert from 'node:assert/strict'
import test from 'node:test'

import { buildFeedPage, diversifyFeedWindow } from '../../lib/feed-ranking.ts'
import type { FeedItem } from '../../lib/feed-types.ts'

function item(
  key: string,
  at: string,
  userId: string,
  hasMatch: boolean
): FeedItem {
  return {
    key,
    type: 'post',
    at,
    user: { id: userId, username: userId, avatar_url: null },
    match: hasMatch ? {
      id: `match-${key}`,
      home: 'Home',
      away: 'Away',
      home_score: null,
      away_score: null,
      competition: null,
    } : null,
    likedByMe: false,
  }
}

test('discover ordering is deterministic and alternates content buckets when available', () => {
  const input = [
    item('m1', '2026-07-19T10:00:00Z', 'a', true),
    item('m2', '2026-07-19T09:00:00Z', 'b', true),
    item('g1', '2026-07-19T08:00:00Z', 'c', false),
    item('g2', '2026-07-19T07:00:00Z', 'd', false),
  ]
  const first = diversifyFeedWindow(input)
  const second = diversifyFeedWindow(input)

  assert.deepEqual(first.map(entry => entry.key), ['m1', 'g1', 'm2', 'g2'])
  assert.deepEqual(second.map(entry => entry.key), first.map(entry => entry.key))
})

test('author cooldown prevents three consecutive entries when alternatives exist', () => {
  const result = diversifyFeedWindow([
    item('a1', '2026-07-19T10:00:00Z', 'a', true),
    item('a2', '2026-07-19T09:00:00Z', 'a', false),
    item('a3', '2026-07-19T08:00:00Z', 'a', true),
    item('b1', '2026-07-19T07:00:00Z', 'b', false),
  ])

  assert.notDeepEqual(result.slice(0, 3).map(entry => entry.user.id), ['a', 'a', 'a'])
})

test('cursor follows the chronological page boundary rather than ranked display order', () => {
  const input = [
    item('g2', '2026-07-19T07:00:00Z', 'd', false),
    item('m1', '2026-07-19T10:00:00Z', 'a', true),
    item('g1', '2026-07-19T08:00:00Z', 'c', false),
    item('m2', '2026-07-19T09:00:00Z', 'b', true),
  ]
  const page = buildFeedPage(input, 'discover', 3)

  assert.equal(page.nextCursor, '2026-07-19T08:00:00Z')
  assert.deepEqual(new Set(page.items.map(entry => entry.key)), new Set(['m1', 'm2', 'g1']))
})
