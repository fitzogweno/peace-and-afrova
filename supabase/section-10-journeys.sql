-- Section 10: trip lifecycle tracking (applied live 28 Dec 2026 as journey_tracking)
create table if not exists public.journey_events (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid references public.enquiries(id) on delete cascade,
  booking_ref text,
  kind text not null,
  detail text,
  actor text not null default 'system',
  created_at timestamptz not null default now()
);
create index if not exists journey_events_enquiry_idx on public.journey_events (enquiry_id, created_at desc);
create index if not exists journey_events_ref_kind_idx on public.journey_events (booking_ref, kind, created_at desc);
alter table public.journey_events enable row level security;
revoke all on public.journey_events from anon, authenticated;
grant select, insert, update, delete on public.journey_events to service_role;

alter table public.enquiries
  add column if not exists closed_at timestamptz,
  add column if not exists closed_reason text,
  add column if not exists reminders_paused_until timestamptz;
alter table public.quotations add column if not exists travel_end date;
