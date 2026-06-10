import 'react-native-url-polyfill/auto'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing Supabase config. Copy mobile/.env.example to mobile/.env and set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.'
  )
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
})

// Types matching the Footlog schema (same as web lib/supabase.ts)
export type Competition = {
  id: string
  name: string
  slug: string
  country: string | null
  logo_url: string | null
}

export type Team = {
  id: string
  name: string
  short_name?: string | null
  logo_url: string | null
}

export type MatchStatus = 'scheduled' | 'live' | 'halftime' | 'finished' | 'postponed' | 'cancelled'

export type Match = {
  id: string
  home_score: number | null
  away_score: number | null
  status: MatchStatus
  kickoff_at: string
  venue?: string | null
  round: string | null
  home_team?: Team
  away_team?: Team
  season?: {
    year?: string
    competition?: Competition
  }
}

export type Profile = {
  id: string
  username: string
  bio: string | null
  avatar_url: string | null
  created_at: string
}

export type UserList = {
  id: string
  user_id: string
  name: string
  description: string | null
  is_public: boolean
  created_at: string
  user?: { username: string }
  match_count?: number
}

export type Comment = {
  id: string
  body: string
  created_at: string
  likes_count: number
  user?: { id: string; username: string; avatar_url: string | null }
  replies?: Comment[]
}

export type Standing = {
  position: number
  played: number
  won: number
  drawn: number
  lost: number
  goal_difference: number
  points: number
  team?: { id: string; name: string; logo_url: string | null }
}

export type Prediction = {
  home_win_prob: number
  draw_prob: number
  away_win_prob: number
  model_accuracy?: number | null
  likely_home_score?: number | null
  likely_away_score?: number | null
  score_prob?: number | null
}

// Shared select fragment for match cards — same shape the web app queries
export const MATCH_CARD_SELECT = `
  id, home_score, away_score, status, kickoff_at, round,
  home_team:teams(id, name, logo_url),
  away_team:teams(id, name, logo_url),
  season:seasons(year, competition:competitions(id, name, slug, country, logo_url))
`
