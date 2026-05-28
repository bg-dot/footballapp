-- Run in Supabase SQL editor

ALTER TABLE users ADD COLUMN IF NOT EXISTS bio text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS username_changed_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_changed_at timestamptz;
