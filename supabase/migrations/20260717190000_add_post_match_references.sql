alter table public.posts
  add column match_reference text;

alter table public.posts
  add constraint posts_match_reference_value
  check (match_reference is null or match_reference in ('stats', 'lineups'));

alter table public.posts
  add constraint posts_match_reference_requires_match
  check (match_reference is null or match_id is not null);
