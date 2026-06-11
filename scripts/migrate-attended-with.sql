-- ─────────────────────────────────────────────────────────────────────────────
-- "Watched with" companion on stadium attendance
-- Run this ONCE in the Supabase SQL editor. Safe to re-run.
-- ─────────────────────────────────────────────────────────────────────────────

-- Free-text companion name ("Dad", "Ali") or a linked 90X user.
-- When it's a linked user, attended_with stores their username and the
-- ticket renders both names.
ALTER TABLE user_match_logs ADD COLUMN IF NOT EXISTS attended_with text;
ALTER TABLE user_match_logs ADD COLUMN IF NOT EXISTS attended_with_user_id uuid REFERENCES users(id) ON DELETE SET NULL;

DO $$ BEGIN
  ALTER TABLE user_match_logs ADD CONSTRAINT user_match_logs_attended_with_length
    CHECK (attended_with IS NULL OR char_length(attended_with) <= 50) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
