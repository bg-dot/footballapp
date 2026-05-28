-- Run this in your Supabase SQL editor once before using the AI predictions.

CREATE TABLE IF NOT EXISTS match_predictions (
  match_id       UUID PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
  home_win_prob  FLOAT NOT NULL,
  draw_prob      FLOAT NOT NULL,
  away_win_prob  FLOAT NOT NULL,
  model_accuracy FLOAT,
  predicted_at   TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE match_predictions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read"
  ON match_predictions FOR SELECT
  USING (true);
