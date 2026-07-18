export type FeedItem = {
  key: string
  type: 'watched' | 'rated' | 'review' | 'post'
  at: string
  user: {
    id: string
    username: string
    avatar_url: string | null
    is_editorial?: boolean
  }
  match: {
    id: string
    home: string
    away: string
    home_score: number | null
    away_score: number | null
    competition: string | null
  } | null
  rating?: number
  body?: string
  likes?: number
  commentId?: string
  postId?: string
  matchReference?: 'stats' | 'lineups' | null
  likedByMe: boolean
}

export type FeedPageResult = {
  items: FeedItem[]
  nextCursor: string | null
}
