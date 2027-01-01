-- Section 12: payment schedule, guest requests (more time, split, cancel), cancellations and acceptance evidence.
-- Additive only: new columns are nullable and new tables are locked to the service role (RLS on, no access for anon or signed-in users).

alter table public.bookings add column if not exists balance_due_date date;      -- the agreed last day to pay the balance (changes when an extension is approved)
alter table public.bookings add column if not exists policy_snapshot jsonb;      -- the payment and cancellation rules the guest accepted
alter table public.bookings add column if not exists accepted_at timestamptz;
alter table public.bookings add column if not exists accepted_ip text;
alter table public.bookings add column if not exists accepted_ua text;

create table if not exists public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null,
  booking_ref text not null,
  kind text not null check (kind in ('extension', 'split', 'cancel')),
  requested_date date,
  note text,
  status text not null default 'Pending' check (status in ('Pending', 'Approved', 'Declined')),
  decided_date date,
  admin_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists payment_requests_booking_idx on public.payment_requests (booking_id, status);

create table if not exists public.booking_cancellations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null,
  booking_ref text not null,
  initiated_by text not null check (initiated_by in ('guest', 'admin', 'system')),
  reason text,
  days_before int not null,
  rate numeric not null,
  total numeric not null,
  paid numeric not null,
  charge numeric not null,
  refund numeric not null default 0,
  owed numeric not null default 0,
  resolution text not null check (resolution in ('refund', 'credit', 'none', 'collect')),
  credit_expires date,
  currency text,
  admin_note text,
  created_at timestamptz not null default now()
);
create index if not exists booking_cancellations_booking_idx on public.booking_cancellations (booking_id);

alter table public.payment_requests enable row level security;
alter table public.booking_cancellations enable row level security;
revoke all on public.payment_requests from anon, authenticated;
revoke all on public.booking_cancellations from anon, authenticated;
grant select, insert, update, delete on public.payment_requests to service_role;
grant select, insert, update, delete on public.booking_cancellations to service_role;
