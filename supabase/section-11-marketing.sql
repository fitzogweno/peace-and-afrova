-- Section 11: marketing consent and offers email.
-- Guests opt in when they create a portal account (or later in the portal). Only opted-in people are ever emailed offers.
-- Every offers email carries a personal one-click unsubscribe link. RLS on, no direct access for anon or signed-in users.

create table if not exists public.marketing_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  full_name text,
  source text not null default 'portal_signup',
  consent_text text,
  consent_at timestamptz not null default now(),
  status text not null default 'subscribed' check (status in ('subscribed', 'unsubscribed')),
  unsubscribe_token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  unsubscribed_at timestamptz,
  last_emailed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists marketing_subscribers_email_uq on public.marketing_subscribers (lower(email));
create unique index if not exists marketing_subscribers_token_uq on public.marketing_subscribers (unsubscribe_token);

create table if not exists public.marketing_campaigns (
  id uuid primary key default gen_random_uuid(),
  subject text not null,
  heading text not null,
  body text not null,
  button_label text,
  button_url text,
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  recipients int not null default 0,
  delivered int not null default 0,
  created_by text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

alter table public.marketing_subscribers enable row level security;
alter table public.marketing_campaigns enable row level security;
revoke all on public.marketing_subscribers from anon, authenticated;
revoke all on public.marketing_campaigns from anon, authenticated;
grant select, insert, update, delete on public.marketing_subscribers to service_role;
grant select, insert, update, delete on public.marketing_campaigns to service_role;
