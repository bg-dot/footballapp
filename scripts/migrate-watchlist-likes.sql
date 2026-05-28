-- Run in Supabase SQL editor

CREATE TABLE IF NOT EXISTS user_match_watchlist (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  match_id uuid REFERENCES matches(id) ON DELETE CASCADE NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE(user_id, match_id)
);

CREATE TABLE IF NOT EXISTS user_match_likes (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  match_id uuid REFERENCES matches(id) ON DELETE CASCADE NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE(user_id, match_id)
);

ALTER TABLE user_match_watchlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_match_likes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own watchlist"
  ON user_match_watchlist FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY "Users manage own likes"
  ON user_match_likes FOR ALL
  USING (auth.uid() = user_id);
