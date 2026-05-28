import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

// Browser client — use this in components
export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Types matching our schema
export type Competition = {
  id: string
  name: string
  slug: string
  country: string | null
  type: string
  logo_url: string | null
  api_football_id: number
}

export type Team = {
  id: string
  name: string
  short_name: string | null
  logo_url: string | null
  country: string | null
}

export type Match = {
  id: string
  season_id: string
  home_team_id: string
  away_team_id: string
  home_score: number | null
  away_score: number | null
  status: 'scheduled' | 'live' | 'halftime' | 'finished' | 'postponed' | 'cancelled'
  kickoff_at: string
  venue: string | null
  round: string | null
  home_team?: Team
  away_team?: Team
  season?: {
    competition?: Competition
  }
}

export type RatingSummary = {
  match_id: string
  avg_rating: number
  total_ratings: number
}

export type WatchSummary = {
  match_id: string
  total_watchers: number
}

export type UserMatchRating = {
  id: string
  user_id: string
  match_id: string
  rating: number
  created_at: string
}

export type UserMatchLog = {
  id: string
  user_id: string
  match_id: string
  watched_at: string
  note: string | null
}

export type UserList = {
  id: string
  user_id: string
  name: string
  description: string | null
  is_public: boolean
  created_at: string
  users?: { username: string }
}

export type UserListMatch = {
  id: string
  list_id: string
  match_id: string
  added_at: string
  note: string | null
  matches?: Match
}
