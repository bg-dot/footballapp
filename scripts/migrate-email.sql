-- ─────────────────────────────────────────────────────────────────────────────
-- Email preferences + send log (weekly digest, streak reminders)
-- Run this ONCE in the Supabase SQL editor (after the previous migrations).
-- Safe to re-run: everything is IF NOT EXISTS / idempotent.
-- ─────────────────────────────────────────────────────────────────────────────

-- ═══ 1. Per-user email preferences ═══════════════════════════════════════════
-- A row is created lazily the first time a send is attempted (default = all
-- opted in except product updates). unsubscribe_token lets the email's
-- unsubscribe link work without a login.

CREATE TABLE IF NOT EXISTS email_preferences (
  user_id           uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  weekly_digest     boolean NOT NULL DEFAULT true,
  streak_reminders  boolean NOT NULL DEFAULT true,
  product_updates   boolean NOT NULL DEFAULT false,
  unsubscribe_token uuid NOT NULL DEFAULT gen_random_uuid(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE email_preferences ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'email_preferences' AND policyname = 'email_prefs: own read') THEN
    CREATE POLICY "email_prefs: own read" ON email_preferences FOR SELECT USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'email_preferences' AND policyname = 'email_prefs: own update') THEN
    CREATE POLICY "email_prefs: own update" ON email_preferences FOR UPDATE
      USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'email_preferences' AND policyname = 'email_prefs: own insert') THEN
    CREATE POLICY "email_prefs: own insert" ON email_preferences FOR INSERT
      WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

-- ═══ 2. Send log ═════════════════════════════════════════════════════════════
-- Written only by the service role (cron routes). Used to dedupe (never send
-- the same type to the same user twice in a day) and to respect Resend's
-- free-tier 100/day cap.

CREATE TABLE IF NOT EXISTS email_log (
  id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  type    text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE email_log ENABLE ROW LEVEL SECURITY;
-- No policies: only the service role (which bypasses RLS) reads or writes.

CREATE INDEX IF NOT EXISTS idx_email_log_user_type ON email_log (user_id, type, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_log_sent_at   ON email_log (sent_at DESC);
