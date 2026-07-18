-- Day 1 / Day 7 return rate, computed from analytics_events (the sink
-- lib/analytics.ts writes to via /api/track — see the analytics_events
-- migration). docs/product-review-roadmap.md P1 1.4: this table has no
-- admin UI yet, so run this directly in the Supabase SQL editor.
--
-- Day-N return = of the users who signed up on day D, what fraction fired
-- ANY event (not just returning to sign in — any tracked action) on
-- day D+N. "Any event" is intentionally broad: a like, a feed view, a daily
-- game play all count as "came back", matching the North Star definition in
-- docs/product-review-roadmap.md ("weekly meaningful engagement").

with signups as (
  select user_id, date(created_at) as signup_day
  from analytics_events
  where event = 'signup_completed' and user_id is not null
),
activity as (
  select distinct user_id, date(created_at) as activity_day
  from analytics_events
  where user_id is not null
)
select
  s.signup_day,
  count(distinct s.user_id) as signups,
  count(distinct case when a1.user_id is not null then s.user_id end) as day1_returned,
  round(
    100.0 * count(distinct case when a1.user_id is not null then s.user_id end)
    / nullif(count(distinct s.user_id), 0), 1
  ) as day1_pct,
  count(distinct case when a7.user_id is not null then s.user_id end) as day7_returned,
  round(
    100.0 * count(distinct case when a7.user_id is not null then s.user_id end)
    / nullif(count(distinct s.user_id), 0), 1
  ) as day7_pct
from signups s
left join activity a1 on a1.user_id = s.user_id and a1.activity_day = s.signup_day + 1
left join activity a7 on a7.user_id = s.user_id and a7.activity_day = s.signup_day + 7
group by s.signup_day
order by s.signup_day desc;
