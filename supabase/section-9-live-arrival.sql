-- Section 9: Live Arrival (driver location sharing).
-- Stores ONE row per job: the driver's latest position. Each new position replaces the last, so no trail is kept.
-- The row is deleted when the driver stops sharing, when the guest is picked up, and old rows are purged.
-- Server only: nobody can read or write it with the public key. The site reads it through the service role after checking the guest owns the booking.

create table if not exists public.driver_locations (
  supplier_booking_id uuid primary key references public.supplier_bookings(id) on delete cascade,
  lat          double precision not null check (lat between -90 and 90),
  lng          double precision not null check (lng between -180 and 180),
  accuracy_m   real,
  heading      real,
  speed_mps    real,
  recorded_at  timestamptz not null default now()
);

alter table public.driver_locations enable row level security;
revoke all on public.driver_locations from anon, authenticated;

create index if not exists driver_locations_recorded_at_idx on public.driver_locations (recorded_at);

-- Rollback:
--   drop table if exists public.driver_locations;
