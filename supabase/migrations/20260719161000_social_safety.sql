-- Correct notification targets and put encrypted-message admission behind
-- a server route plus database-enforced consent and quotas.

create or replace function public.notify_on_post_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent_author uuid;
begin
  if new.parent_id is null then return new; end if;
  select user_id into parent_author
  from public.posts
  where id = new.parent_id;

  if parent_author is not null and parent_author <> new.user_id then
    insert into public.notifications (user_id, actor_id, type, post_id)
    values (parent_author, new.user_id, 'post_reply', new.parent_id);
  end if;
  return new;
end;
$$;

revoke all on function public.notify_on_post_reply() from public, anon, authenticated;

create index if not exists direct_messages_sender_created_idx
  on public.direct_messages (sender_id, created_at desc);
create index if not exists direct_messages_sender_recipient_created_idx
  on public.direct_messages (sender_id, recipient_id, created_at desc);

create or replace function public.enforce_message_device_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $device_quota$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.user_id::text, 1)
  );

  -- Clearing browser storage can create abandoned device records. Removing only
  -- devices unseen for 30 days cannot delete a live 24-hour conversation.
  delete from public.message_devices
  where user_id = new.user_id
    and last_seen_at < now() - interval '30 days';

  if (
    select count(*) from public.message_devices
    where user_id = new.user_id
  ) >= 5 then
    raise exception 'message device limit exceeded' using errcode = '23514';
  end if;

  return new;
end;
$device_quota$;

revoke all on function public.enforce_message_device_quota()
  from public, anon, authenticated;

drop trigger if exists message_devices_quota on public.message_devices;
create trigger message_devices_quota
before insert on public.message_devices
for each row execute function public.enforce_message_device_quota();

create or replace function public.enforce_direct_message_admission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $message_admission$
begin
  -- Serialize each sender's quota check and insert. Without this lock,
  -- concurrent requests could all observe a count below the threshold.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.sender_id::text, 0)
  );

  -- The API validates these relationships for a friendly response. Repeat the
  -- check here because service-role callers bypass RLS.
  if not exists (
    select 1 from public.message_devices
    where id = new.sender_device_id and user_id = new.sender_id
  ) or not exists (
    select 1 from public.message_devices
    where id = new.recipient_device_id and user_id = new.recipient_id
  ) then
    raise exception 'invalid message devices' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.users
    where id = new.recipient_id and is_test = true
  ) then
    raise exception 'recipient does not accept messages' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.user_follows
    where follower_id = new.recipient_id and following_id = new.sender_id
  ) and not exists (
    select 1 from public.direct_messages
    where expires_at > now()
      and (
        (sender_id = new.sender_id and recipient_id = new.recipient_id)
        or (sender_id = new.recipient_id and recipient_id = new.sender_id)
      )
  ) then
    raise exception 'recipient does not accept messages' using errcode = '42501';
  end if;

  if (
    select count(*) from public.direct_messages
    where sender_id = new.sender_id
      and created_at >= now() - interval '1 minute'
  ) >= 20 or (
    select count(*) from public.direct_messages
    where sender_id = new.sender_id
      and recipient_id = new.recipient_id
      and created_at >= now() - interval '1 minute'
  ) >= 10 or (
    select count(*) from public.direct_messages
    where sender_id = new.sender_id
      and created_at >= now() - interval '1 day'
  ) >= 200 then
    raise exception 'message rate limit exceeded' using errcode = '42501';
  end if;

  return new;
end;
$message_admission$;

revoke all on function public.enforce_direct_message_admission()
  from public, anon, authenticated;

drop trigger if exists direct_messages_admission on public.direct_messages;
create trigger direct_messages_admission
before insert on public.direct_messages
for each row execute function public.enforce_direct_message_admission();

drop policy if exists "direct messages: sender insert encrypted"
  on public.direct_messages;
revoke insert on public.direct_messages from authenticated;
