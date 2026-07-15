-- ─────────────────────────────────────────────────────────────────────────────
-- Match highlight videos (YouTube)
-- Run this entire file ONCE in the Supabase SQL editor.
-- Safe to re-run: everything is IF NOT EXISTS / idempotent.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE matches ADD COLUMN IF NOT EXISTS youtube_video_id text;

-- Only scripts/sync-highlights.js (running with the service-role key, which
-- bypasses RLS/column grants entirely) should ever set this — never a user
-- through PostgREST. Same idiom as comments.likes_count in
-- scripts/migrate-hardening.sql. REVOKE is itself idempotent, so no
-- exception handling needed for re-runs.
REVOKE INSERT (youtube_video_id), UPDATE (youtube_video_id) ON matches FROM anon, authenticated;
