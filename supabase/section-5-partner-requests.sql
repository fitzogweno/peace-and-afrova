-- ===== Section 5: partner requests, quotations and one-click accept ======================================
-- Matched to your real schema (partner_quotations.request_id and validity_date; supplier_bookings had no partner_id).
-- Run before deploying the accept-quote code. It first CHECKS the columns it relies on and stops with a readable message if any are missing.
do $$
declare
  missing text := '';
  need jsonb := '{
    "service_requests": ["id","partner_id","destination","service_type","travel_date","party_size","details","status"],
    "partner_quotations": ["id","request_id","partner_id","net_amount","currency","inclusions"],
    "supplier_bookings": ["id","quotation_id","service_description","supplier_name","confirmation_number","status","job_status"],
    "partners": ["id","company_name","email"]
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
    raise exception 'Section 5 stopped. Missing columns:% . Actual columns: %', missing,
      (select string_agg(table_name || '(' || cols || ')', ' | ') from (
         select table_name, string_agg(column_name, ',' order by ordinal_position) cols from information_schema.columns
         where table_schema = 'public' and table_name in ('service_requests','partner_quotations','supplier_bookings','partners') group by table_name) x);
  end if;
end $$;

-- Columns whose type must match another table's id (uuid or bigint): build them from the real type.
do $$
declare qtype text; ptype text;
begin
  select format_type(a.atttypid, a.atttypmod) into qtype from pg_attribute a where a.attrelid = 'public.quotations'::regclass and a.attname = 'id';
  select format_type(a.atttypid, a.atttypmod) into ptype from pg_attribute a where a.attrelid = 'public.partners'::regclass and a.attname = 'id';
  execute format('alter table public.service_requests add column if not exists quotation_id %s', qtype);
  execute format('alter table public.supplier_bookings add column if not exists partner_id %s', ptype);   -- partner pages already filter on this
end $$;

alter table public.service_requests   add column if not exists rfq_group uuid;           -- requests sent together to compete
alter table public.service_requests   add column if not exists accepted_at timestamptz;
alter table public.partner_quotations add column if not exists status text not null default 'submitted';
alter table public.partner_quotations add column if not exists submitted_at timestamptz default now();
alter table public.supplier_bookings  add column if not exists service_date date;       -- for partner jobs with no client trip
alter table public.supplier_bookings  add column if not exists cost_amount numeric;     -- accepted partner net price
alter table public.supplier_bookings  add column if not exists cost_currency text;
alter table public.supplier_bookings  add column if not exists source_partner_quotation_id text;
create index if not exists service_requests_rfq_group_idx on public.service_requests (rfq_group);
create index if not exists supplier_bookings_partner_id_idx on public.supplier_bookings (partner_id);

-- The admin and partner pages embed `partner_quotations(*)` from service_requests and `service_requests(...)` from partner_quotations.
-- Those need a foreign key; create it only if none exists between the two tables.
do $$
begin
  if not exists (select 1 from pg_constraint where contype = 'f' and conrelid = 'public.partner_quotations'::regclass
                 and confrelid = 'public.service_requests'::regclass) then
    begin
      alter table public.partner_quotations
        add constraint partner_quotations_request_id_fkey foreign key (request_id) references public.service_requests (id) on delete cascade;
    exception when others then
      raise notice 'Could not add the foreign key partner_quotations.request_id -> service_requests.id (%). Existing rows may point to missing requests.', sqlerrm;
    end;
  end if;
end $$;

create or replace function public.accept_partner_quote(p_request_id text, p_quote_id text, p_confirmation text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.service_requests%rowtype;
  q public.partner_quotations%rowtype;
  p public.partners%rowtype;
  v_job text;
  v_closed jsonb := '[]'::jsonb;
begin
  select * into r from public.service_requests where id::text = p_request_id for update;   -- serialises double clicks
  if not found then raise exception 'REQUEST_NOT_FOUND'; end if;
  select * into q from public.partner_quotations where id::text = p_quote_id and request_id::text = r.id::text;
  if not found then raise exception 'QUOTE_NOT_FOUND'; end if;

  if r.status = 'accepted' then
    select id::text into v_job from public.supplier_bookings where source_partner_quotation_id = q.id::text limit 1;
    return jsonb_build_object('alreadyAccepted', true, 'job_id', v_job, 'partner_id', r.partner_id::text, 'closed', '[]'::jsonb);
  end if;
  if r.status = 'closed' then raise exception 'REQUEST_CLOSED'; end if;

  select * into p from public.partners where id::text = r.partner_id::text;

  insert into public.supplier_bookings
    (partner_id, quotation_id, service_description, service_date, supplier_name, confirmation_number,
     status, job_status, cost_amount, cost_currency, source_partner_quotation_id)
  values
    (r.partner_id, r.quotation_id, r.service_type || ' - ' || r.destination, nullif(r.travel_date::text, '')::date,
     p.company_name, p_confirmation, 'Booked', 'Pending', q.net_amount, q.currency, q.id::text)
  returning id::text into v_job;

  update public.partner_quotations set status = 'accepted' where id = q.id;
  update public.partner_quotations set status = 'declined' where request_id = r.id and id <> q.id;
  update public.service_requests   set status = 'accepted', accepted_at = now() where id = r.id;

  if r.rfq_group is not null then
    with closed as (
      update public.service_requests set status = 'closed'
      where rfq_group = r.rfq_group and id <> r.id and status <> 'accepted'
      returning id, partner_id)
    select coalesce(jsonb_agg(jsonb_build_object('request_id', closed.id::text, 'partner_id', closed.partner_id::text)), '[]'::jsonb)
      into v_closed from closed;
    update public.partner_quotations set status = 'declined'
    where request_id in (select id from public.service_requests where rfq_group = r.rfq_group and id <> r.id);
  end if;

  return jsonb_build_object('alreadyAccepted', false, 'job_id', v_job, 'confirmation_number', p_confirmation,
                            'partner_id', r.partner_id::text, 'closed', v_closed);
end $$;
revoke all on function public.accept_partner_quote(text, text, text) from public, anon, authenticated;
grant execute on function public.accept_partner_quote(text, text, text) to service_role;
