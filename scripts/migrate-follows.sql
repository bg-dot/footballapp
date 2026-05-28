-- Run in Supabase SQL editor

CREATE TABLE IF NOT EXISTS user_follows (
  id          uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  follower_id uuid REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  following_id uuid REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  created_at  timestamptz DEFAULT now(),
  UNIQUE(follower_id, following_id)
);

ALTER TABLE user_follows ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view follows"
  ON user_follows FOR SELECT USING (true);

CREATE POLICY "Users can follow others"
  ON user_follows FOR INSERT WITH CHECK (auth.uid() = follower_id);

CREATE POLICY "Users can unfollow"
  ON user_follows FOR DELETE USING (auth.uid() = follower_id);
