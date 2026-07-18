-- Day 1 / Day 7 return counts for real beta users.
-- Existing pre-launch accounts and the official editorial account are excluded.
-- With a small beta, prefer the returned counts over percentages.

with eligible_users as (
  select id
  from users
  where coalesce(is_test, false) = false
    and coalesce(is_editorial, false) = false
),
signups as (
  select e.user_id, date(min(e.created_at)) as signup_day
  from analytics_events e
  join eligible_users u on u.id = e.user_id
  where e.event = 'signup_completed'
  group by e.user_id
),
activity as (
  select distinct e.user_id, date(e.created_at) as activity_day
  from analytics_events e
  join eligible_users u on u.id = e.user_id
)
select
  s.signup_day,
  count(*) as signups,
  count(*) filter (where a1.user_id is not null) as day1_returned,
  round(100.0 * count(*) filter (where a1.user_id is not null) / nullif(count(*), 0), 1) as day1_pct,
  count(*) filter (where a7.user_id is not null) as day7_returned,
  round(100.0 * count(*) filter (where a7.user_id is not null) / nullif(count(*), 0), 1) as day7_pct
from signups s
left join activity a1
  on a1.user_id = s.user_id and a1.activity_day = s.signup_day + 1
left join activity a7
  on a7.user_id = s.user_id and a7.activity_day = s.signup_day + 7
group by s.signup_day
order by s.signup_day desc;
