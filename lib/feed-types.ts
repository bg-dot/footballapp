export type MatchStatAnchor = {
  kind: 'match_stat'
  sourceKey: string
  playerId: null
  snapshot: {
    label: string
    home: number | string
    away: number | string
    home_team: string
    away_team: string
    captured_at: string
  }
}

export type LineupPlayerAnchor = {
  kind: 'lineup_player'
  sourceKey: null
  playerId: string
  snapshot: {
    player: string
    team?: string
    position?: string
    number?: number
    started?: boolean
    captured_at: string
  }
}

export type ContentAnchor = MatchStatAnchor | LineupPlayerAnchor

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
  anchor?: ContentAnchor | null
  likedByMe: boolean
}

export type FeedPageResult = {
  items: FeedItem[]
  nextCursor: string | null
}
