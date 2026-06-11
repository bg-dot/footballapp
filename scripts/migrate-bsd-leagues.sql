-- Run in Supabase SQL editor (one time)
-- Adds competitions rows for leagues we want to pull from BSD beyond the
-- original 12. api_football_id values below are best-effort — verify against
-- your API-Football plan if you also sync these via scripts/sync.js.

INSERT INTO competitions (name, slug, country, api_football_id, type)
SELECT * FROM (VALUES
  ('Belgian Pro League',  'belgium-pro-league',       'Belgium',      144, 'league'),
  ('Saudi Pro League',    'saudi-pro-league',         'Saudi Arabia', 307, 'league'),
  ('Championship',        'championship',             'England',      40,  'league'),
  ('Super League Greece', 'greece-super-league',      'Greece',       197, 'league'),
  ('J1 League',           'j1-league',                'Japan',        98,  'league'),
  ('Brasileirão Série A', 'brasileirao',              'Brazil',       71,  'league'),
  ('Eliteserien',         'norway-eliteserien',       'Norway',       103, 'league'),
  ('Veikkausliiga',       'finland-veikkausliiga',    'Finland',      244, 'league'),
  ('Allsvenskan',         'sweden-allsvenskan',       'Sweden',       113, 'league'),
  ('Swiss Super League',  'switzerland-super-league', 'Switzerland',  207, 'league')
) AS v(name, slug, country, api_football_id, type)
WHERE NOT EXISTS (
  SELECT 1 FROM competitions c WHERE c.api_football_id = v.api_football_id
);
