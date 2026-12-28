-- Section 7: Trip Companion push notifications. One row per guest device that turned alerts on.
-- RLS is on with no policies: only the server (service role) can read or write, so push keys never reach a browser.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  booking_ref text not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_success_at timestamptz
);
create index if not exists push_subscriptions_ref_idx on public.push_subscriptions (booking_ref);
alter table public.push_subscriptions enable row level security;

-- Server-only access: the service role reads and writes, the public roles get nothing. (Applied live as push_subscriptions_service_role_grants.)
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;
