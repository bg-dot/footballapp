-- Device-bound end-to-end encrypted direct messages.
-- Private keys never leave the browser. Live rows expire after 24 hours and a
-- one-minute pg_cron job removes expired ciphertext from the primary database.

create extension if not exists pg_cron with schema pg_catalog;

create table public.message_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  public_key_jwk jsonb not null,
  fingerprint text not null,
  device_name text not null default 'Bu tarayıcı',
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint message_devices_public_key_shape check (
    jsonb_typeof(public_key_jwk) = 'object'
    and public_key_jwk ->> 'kty' = 'EC'
    and public_key_jwk ->> 'crv' = 'P-256'
    and length(coalesce(public_key_jwk ->> 'x', '')) between 40 and 60
    and length(coalesce(public_key_jwk ->> 'y', '')) between 40 and 60
  ),
  constraint message_devices_fingerprint_format check (
    fingerprint ~ '^[A-F0-9]{4}(-[A-F0-9]{4}){5}$'
  ),
  constraint message_devices_device_name_length check (
    char_length(device_name) between 1 and 60
  ),
  unique (user_id, fingerprint)
);

create index message_devices_recipient_lookup_idx
  on public.message_devices (user_id, last_seen_at desc);

create table public.direct_messages (
  id uuid primary key,
  sender_id uuid not null references public.users(id) on delete cascade,
  recipient_id uuid not null references public.users(id) on delete cascade,
  sender_device_id uuid not null references public.message_devices(id) on delete cascade,
  recipient_device_id uuid not null references public.message_devices(id) on delete cascade,
  ciphertext text not null,
  iv text not null,
  algorithm text not null default 'ECDH-P256/HKDF-SHA256/AES-256-GCM',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  constraint direct_messages_distinct_participants check (sender_id <> recipient_id),
  constraint direct_messages_ciphertext_length check (char_length(ciphertext) between 1 and 8192),
  constraint direct_messages_iv_length check (char_length(iv) between 12 and 64),
  constraint direct_messages_algorithm check (algorithm = 'ECDH-P256/HKDF-SHA256/AES-256-GCM')
);

create index direct_messages_sender_expiry_idx on public.direct_messages (sender_id, expires_at desc);
create index direct_messages_recipient_expiry_idx on public.direct_messages (recipient_id, expires_at desc);
create index direct_messages_expiry_idx on public.direct_messages (expires_at);

create or replace function public.enforce_direct_message_expiry()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.created_at := clock_timestamp();
  new.expires_at := new.created_at + interval '24 hours';
  return new;
end;
$$;

create trigger direct_messages_enforce_expiry
before insert on public.direct_messages
for each row execute function public.enforce_direct_message_expiry();

alter table public.message_devices enable row level security;
alter table public.direct_messages enable row level security;

create policy "message devices: authenticated read"
on public.message_devices for select to authenticated using (true);
create policy "message devices: insert own"
on public.message_devices for insert to authenticated
with check ((select auth.uid()) = user_id);
create policy "message devices: update own"
on public.message_devices for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
create policy "message devices: delete own"
on public.message_devices for delete to authenticated
using ((select auth.uid()) = user_id);

create policy "direct messages: participants read unexpired"
on public.direct_messages for select to authenticated
using (
  expires_at > now()
  and ((select auth.uid()) = sender_id or (select auth.uid()) = recipient_id)
);
create policy "direct messages: sender insert encrypted"
on public.direct_messages for insert to authenticated
with check (
  (select auth.uid()) = sender_id
  and sender_id <> recipient_id
  and exists (
    select 1 from public.message_devices sd
    where sd.id = sender_device_id and sd.user_id = sender_id
  )
  and exists (
    select 1 from public.message_devices rd
    where rd.id = recipient_device_id and rd.user_id = recipient_id
  )
);

revoke all on public.message_devices from anon;
revoke all on public.direct_messages from anon;
revoke all on public.message_devices from authenticated;
revoke all on public.direct_messages from authenticated;
grant select, insert, update, delete on public.message_devices to authenticated;
grant select, insert on public.direct_messages to authenticated;
grant all on public.message_devices to service_role;
grant all on public.direct_messages to service_role;

alter publication supabase_realtime add table public.direct_messages;

select cron.schedule(
  'delete-expired-direct-messages',
  '* * * * *',
  $$delete from public.direct_messages where expires_at <= now()$$
);
