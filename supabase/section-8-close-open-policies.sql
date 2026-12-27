-- Section 8: close the open doors (completes the database lockdown).
-- Found by reading the live database: Section 3 added the admin-only policies, but the ORIGINAL permissive policies
-- (named "Allow admin full access ...", "Allow public inserts ...", and so on, with USING true for anon) were never removed.
-- Postgres combines policies with OR, so those old ones still let anyone holding the public site key read (and, by policy and grant, change)
-- bookings, customers, quotations, payments, supplier bookings (including each driver job link token) and partner details.
-- Every server route uses the service role, which ignores RLS, so removing them does not affect the website's own API routes.
-- The tables the browser still reads keep a narrow policy: public content (services, approved reviews, FAQs, jobs, marquee),
-- partners reading only their own rows, and admin (is_admin()) for everything.
-- Rollback copy of every dropped policy: supabase/section-8-rollback.sql
begin;

-- 1. Remove the old open policies (29 of them).
drop policy if exists "Allow admin full access applications" on public.applications;
drop policy if exists "Allow public insert applications" on public.applications;
drop policy if exists "Allow admin full access to bookings" on public.bookings;
drop policy if exists "Allow admin full access to concierge_requests" on public.concierge_requests;
drop policy if exists "Allow public inserts on concierge_requests" on public.concierge_requests;
drop policy if exists "Allow admin read customers" on public.customers;
drop policy if exists "Allow public inserts on customers" on public.customers;
drop policy if exists "Allow admin read enquiries" on public.enquiries;
drop policy if exists "Allow public inserts on enquiries" on public.enquiries;
drop policy if exists "Allow admin full access faqs" on public.faqs;
drop policy if exists "Allow admin full access jobs" on public.jobs;
drop policy if exists "Allow auth read" on public.partner_applications;
drop policy if exists "Allow public insert" on public.partner_applications;
drop policy if exists "Allow admin full access to quotes" on public.partner_quotations;
drop policy if exists "Allow partners to manage own quotes" on public.partner_quotations;
drop policy if exists "Allow admin full access partners" on public.partners;
drop policy if exists "Allow public insert partners" on public.partners;
drop policy if exists "Partners can update own record" on public.partners;
drop policy if exists "Partners can view own record" on public.partners;
drop policy if exists "Allow public inserts on payments" on public.payments;
drop policy if exists "Allow public reads on payments" on public.payments;
drop policy if exists "Allow admin full access to quotation_items" on public.quotation_items;
drop policy if exists "Allow admin full access to quotations" on public.quotations;
drop policy if exists "Allow admin full access reviews" on public.reviews;
drop policy if exists "Allow public read reviews" on public.reviews;
drop policy if exists "Allow admin full access" on public.service_requests;
drop policy if exists "Allow partners to view own requests" on public.service_requests;
drop policy if exists "Allow admin full access to services" on public.services;
drop policy if exists "Allow admin full access to supplier_bookings" on public.supplier_bookings;

-- 2. The browser reads these tables as a signed-in user but the role had no table privilege at all, so the admin Requests page,
--    the admin Auto-Dispatch offers panel and the partner Requests and Quotations pages were returning "permission denied".
--    The privilege is only a door; the policies above decide which rows each person actually sees.
grant select, insert, update, delete on public.service_requests, public.partner_quotations, public.dispatch_offers to authenticated;

-- 3. Remove privileges nothing needs (TRUNCATE ignores RLS entirely; TRIGGER and REFERENCES are never used from the browser).
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;

-- 4. Anonymous visitors need no privilege on the admin check function (signed-in users still need it for the policies).
revoke execute on function public.is_admin() from anon, public;
grant execute on function public.is_admin() to authenticated;

commit;
