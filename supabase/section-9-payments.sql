-- Section 9: guest payment notices, received amounts and private proof storage (applied live 28 Dec 2026 as payment_notices_and_receipts)
create table if not exists public.payment_notices (
  id uuid primary key default gen_random_uuid(),
  booking_ref text not null,
  booking_id uuid references public.bookings(id) on delete cascade,
  payment_type text not null check (payment_type in ('Deposit','Balance')),
  amount_claimed numeric not null check (amount_claimed > 0),
  currency text not null default 'MUR',
  paid_on date,
  bank_reference text,
  proof_path text,
  status text not null default 'Pending' check (status in ('Pending','Confirmed','Rejected')),
  admin_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists payment_notices_status_idx on public.payment_notices (status, created_at);
create index if not exists payment_notices_ref_idx on public.payment_notices (booking_ref);
alter table public.payment_notices enable row level security;
revoke all on public.payment_notices from anon, authenticated;
grant select, insert, update, delete on public.payment_notices to service_role;

alter table public.payments
  add column if not exists received_amount numeric,
  add column if not exists received_at timestamptz,
  add column if not exists bank_reference text;

insert into storage.buckets (id, name, public) values ('payment-proofs', 'payment-proofs', false) on conflict (id) do nothing;
