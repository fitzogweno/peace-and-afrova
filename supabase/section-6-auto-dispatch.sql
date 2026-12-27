-- ===== Section 6: automatic transport dispatch (offer waterfall) ==========================================
-- Run AFTER Section 5 (it adds supplier_bookings.partner_id, cost_amount, cost_currency, service_date).
-- It first checks the columns it relies on and stops with a readable message if any are missing.
do $$
declare
  missing text := '';
  need jsonb := '{
    "partners": ["id","company_name","contact_name","email","phone","partner_type","status"],
    "supplier_bookings": ["id","quotation_id","service_description","supplier_name","confirmation_number","driver_name","driver_phone",
                          "vehicle_plate","pickup_time","job_status","access_token","partner_id","service_date",
                          "cost_amount","cost_currency","driver_minutes_late"]
  }';
  t text; c text;
begin
  for t in select jsonb_object_keys(need) loop
    for c in select jsonb_array_elements_text(need -> t) loop
      if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t and column_name = c) then
        missing := missing || format(' %s.%s', t, c);
      end if;
    end loop;
  end loop;
  if missing <> '' then
    raise exception 'Section 6 stopped. Missing columns:% . Run Section 5 first, then try again.', missing;
  end if;
end $$;

-- driver_email is written by the manual supplier booking and read by the flight watcher; some databases never had it.
alter table public.supplier_bookings add column if not exists driver_email text;
alter table public.partners add column if not exists dispatch_enabled boolean not null default false;  -- opt-in per transport supplier
alter table public.partners add column if not exists vehicle_classes text[];                           -- null = any class
alter table public.partners add column if not exists compliance_expires_at date;                       -- earliest expiry of licence / insurance / vehicle papers
alter table public.supplier_bookings add column if not exists dispatch_status text;                   -- null = manual; pending, offered, assigned, escalated, cancelled
alter table public.supplier_bookings add column if not exists dispatch_price numeric;                 -- what suppliers are offered for the job
alter table public.supplier_bookings add column if not exists dispatch_currency text default 'MUR';
alter table public.supplier_bookings add column if not exists vehicle_class text;
alter table public.supplier_bookings add column if not exists pax int;
alter table public.supplier_bookings add column if not exists dispatch_alerted_at timestamptz;        -- admin has been told this job needs a human

create table if not exists public.dispatch_offers (
  id bigint generated always as identity primary key,
  job_id text not null,                      -- supplier_bookings.id (text so any id type works)
  partner_id text not null,                  -- partners.id
  token uuid not null default gen_random_uuid() unique,   -- the supplier's private link
  rank int not null default 1,
  status text not null default 'sent' check (status in ('sent','accepted','declined','expired','cancelled')),
  price numeric,
  currency text,
  sent_at timestamptz not null default now(),
  expires_at timestamptz not null,
  responded_at timestamptz
);
create index if not exists dispatch_offers_job_idx on public.dispatch_offers (job_id);
create index if not exists dispatch_offers_partner_idx on public.dispatch_offers (partner_id);
alter table public.dispatch_offers enable row level security;
drop policy if exists admin_all on public.dispatch_offers;
create policy admin_all on public.dispatch_offers for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Offers the next best supplier for a job, or reports that none is left. Safe to call repeatedly:
-- it expires old offers, never has two offers open at once and never offers a job twice to the same supplier.
create or replace function public.dispatch_next(p_job text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  j public.supplier_bookings%rowtype;
  v_pickup timestamptz;
  v_minutes numeric;
  v_window interval;
  v_pid text;
  v_company text; v_contact text; v_email text; v_phone text;
  v_offer public.dispatch_offers%rowtype;
begin
  select * into j from public.supplier_bookings where id::text = p_job for update;
  if not found then raise exception 'JOB_NOT_FOUND'; end if;
  if coalesce(j.dispatch_status, 'manual') not in ('pending', 'offered') then
    return jsonb_build_object('state', coalesce(j.dispatch_status, 'manual'));
  end if;

  update public.dispatch_offers set status = 'expired', responded_at = now()
   where job_id = p_job and status = 'sent' and expires_at <= now();

  if j.service_date is not null and j.pickup_time is not null then
    v_pickup := (j.service_date::text || ' ' || j.pickup_time::text)::timestamp at time zone 'Indian/Mauritius';
    v_minutes := extract(epoch from (v_pickup - now())) / 60;
  end if;

  if exists (select 1 from public.dispatch_offers where job_id = p_job and status = 'sent') then
    update public.supplier_bookings set dispatch_status = 'offered' where id = j.id;
    return jsonb_build_object('state', 'waiting', 'minutes_to_pickup', v_minutes);
  end if;

  -- Rank eligible suppliers: 55% on-time record, 30% acceptance record, 15% fairness (time since last offer).
  -- On-time and acceptance use a prior (90% and 75%) so a new supplier starts neutral and is not judged on one job.
  select x.pid, x.company_name, x.contact_name, x.email, x.phone into v_pid, v_company, v_contact, v_email, v_phone
  from (
    select p.id::text as pid, p.company_name, p.contact_name, p.email, p.phone,
      0.55 * ((coalesce((select count(*) filter (where coalesce(sb.driver_minutes_late, 0) <= 10) from public.supplier_bookings sb
                         where sb.partner_id::text = p.id::text and sb.job_status in ('Picked Up', 'Completed')), 0) + 4.5)
            / (coalesce((select count(*) from public.supplier_bookings sb
                         where sb.partner_id::text = p.id::text and sb.job_status in ('Picked Up', 'Completed')), 0) + 5.0))
    + 0.30 * (((select count(*) from public.dispatch_offers o where o.partner_id = p.id::text and o.status = 'accepted') + 1.5)
            / ((select count(*) from public.dispatch_offers o where o.partner_id = p.id::text and o.status in ('accepted', 'declined', 'expired')) + 2.0))
    + 0.15 * least(extract(epoch from (now() - coalesce((select max(o.sent_at) from public.dispatch_offers o where o.partner_id = p.id::text),
                                                         now() - interval '72 hours'))) / 3600.0 / 72.0, 1.0) as score
    from public.partners p
    where p.status = 'active'
      and p.dispatch_enabled
      and p.partner_type = 'transport'
      and p.compliance_expires_at is not null
      and (v_pickup is null or p.compliance_expires_at >= (v_pickup at time zone 'Indian/Mauritius')::date)
      and (j.vehicle_class is null or p.vehicle_classes is null or j.vehicle_class = any (p.vehicle_classes))
      and not exists (select 1 from public.dispatch_offers o where o.job_id = p_job and o.partner_id = p.id::text)
  ) x
  order by x.score desc, x.pid
  limit 1;

  if v_pid is null then
    update public.supplier_bookings set dispatch_status = 'escalated' where id = j.id;
    return jsonb_build_object('state', 'escalated', 'minutes_to_pickup', v_minutes);
  end if;

  v_window := case
    when v_minutes is null then interval '60 minutes'
    when v_minutes < 360   then interval '10 minutes'
    when v_minutes < 1440  then interval '20 minutes'
    when v_minutes < 4320  then interval '60 minutes'
    else interval '180 minutes' end;

  insert into public.dispatch_offers (job_id, partner_id, rank, price, currency, expires_at)
  values (p_job, v_pid, (select count(*) + 1 from public.dispatch_offers where job_id = p_job),
          j.dispatch_price, coalesce(j.dispatch_currency, 'MUR'), now() + v_window)
  returning * into v_offer;

  update public.supplier_bookings set dispatch_status = 'offered' where id = j.id;

  return jsonb_build_object('state', 'offered', 'offer_id', v_offer.id, 'token', v_offer.token, 'expires_at', v_offer.expires_at,
    'minutes_to_pickup', v_minutes,
    'partner', jsonb_build_object('id', v_pid, 'company_name', v_company, 'contact_name', v_contact, 'email', v_email, 'phone', v_phone));
end $$;

-- A supplier answers an offer through their private link. Accepting assigns the job in the same transaction.
create or replace function public.dispatch_respond(p_token uuid, p_action text, p_driver_name text, p_driver_phone text,
                                                   p_vehicle_plate text, p_driver_email text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.dispatch_offers%rowtype;
  j public.supplier_bookings%rowtype;
  v_company text;
begin
  select * into o from public.dispatch_offers where token = p_token for update;
  if not found then return jsonb_build_object('error', 'OFFER_NOT_FOUND'); end if;
  if o.status <> 'sent' then return jsonb_build_object('error', 'OFFER_CLOSED', 'status', o.status); end if;
  if o.expires_at <= now() then
    update public.dispatch_offers set status = 'expired', responded_at = now() where id = o.id;
    return jsonb_build_object('error', 'OFFER_EXPIRED', 'job_id', o.job_id);
  end if;

  select * into j from public.supplier_bookings where id::text = o.job_id for update;
  if not found or coalesce(j.dispatch_status, 'manual') not in ('pending', 'offered') then
    update public.dispatch_offers set status = 'cancelled', responded_at = now() where id = o.id;
    return jsonb_build_object('error', 'JOB_TAKEN');
  end if;

  if p_action = 'decline' then
    update public.dispatch_offers set status = 'declined', responded_at = now() where id = o.id;
    return jsonb_build_object('declined', true, 'job_id', o.job_id);
  end if;

  if p_action <> 'accept' then return jsonb_build_object('error', 'BAD_ACTION'); end if;
  if coalesce(btrim(p_driver_name), '') = '' or coalesce(btrim(p_driver_phone), '') = '' or coalesce(btrim(p_vehicle_plate), '') = '' then
    return jsonb_build_object('error', 'DRIVER_DETAILS_REQUIRED');
  end if;

  select company_name into v_company from public.partners where id::text = o.partner_id;

  update public.dispatch_offers set status = 'accepted', responded_at = now() where id = o.id;
  update public.dispatch_offers set status = 'cancelled', responded_at = now() where job_id = o.job_id and status = 'sent' and id <> o.id;

  update public.supplier_bookings set
    partner_id = (select id from public.partners where id::text = o.partner_id),
    supplier_name = v_company,
    driver_name = btrim(p_driver_name),
    driver_phone = btrim(p_driver_phone),
    driver_email = nullif(btrim(coalesce(p_driver_email, '')), ''),
    vehicle_plate = upper(btrim(p_vehicle_plate)),
    cost_amount = o.price,
    cost_currency = o.currency,
    status = 'Booked',
    dispatch_status = 'assigned'
  where id = j.id;

  return jsonb_build_object('accepted', true, 'job_id', o.job_id, 'access_token', j.access_token, 'company_name', v_company);
end $$;

-- Admin stops automatic dispatch for a job (for example to book a supplier by hand).
create or replace function public.dispatch_cancel(p_job text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.dispatch_offers set status = 'cancelled', responded_at = now() where job_id = p_job and status = 'sent';
  update public.supplier_bookings set dispatch_status = 'cancelled' where id::text = p_job and coalesce(dispatch_status, '') in ('pending', 'offered', 'escalated');
end $$;

revoke all on function public.dispatch_next(text) from public, anon, authenticated;
revoke all on function public.dispatch_respond(uuid, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.dispatch_cancel(text) from public, anon, authenticated;
grant execute on function public.dispatch_next(text) to service_role;
grant execute on function public.dispatch_respond(uuid, text, text, text, text, text) to service_role;
grant execute on function public.dispatch_cancel(text) to service_role;
