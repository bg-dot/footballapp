-- Cover moderation foreign keys for delete/update checks and admin review queries.
create index if not exists reports_reporter_idx
  on public.reports (reporter_id);

create index if not exists reports_reviewed_by_idx
  on public.reports (reviewed_by)
  where reviewed_by is not null;
