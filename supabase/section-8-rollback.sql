-- Puts back the policies Section 8 removed (only if something you rely on breaks; it re-opens the data to the public key).
begin;
create policy "Allow admin full access applications" on public.applications as permissive for all to anon, authenticated using (true);
create policy "Allow public insert applications" on public.applications as permissive for insert to anon with check (true);
create policy "Allow admin full access to bookings" on public.bookings as permissive for all to anon, authenticated using (true);
create policy "Allow admin full access to concierge_requests" on public.concierge_requests as permissive for all to anon, authenticated using (true);
create policy "Allow public inserts on concierge_requests" on public.concierge_requests as permissive for insert to anon with check (true);
create policy "Allow admin read customers" on public.customers as permissive for select to anon, authenticated using (true);
create policy "Allow public inserts on customers" on public.customers as permissive for insert to anon with check (true);
create policy "Allow admin read enquiries" on public.enquiries as permissive for select to anon, authenticated using (true);
create policy "Allow public inserts on enquiries" on public.enquiries as permissive for insert to anon with check (true);
create policy "Allow admin full access faqs" on public.faqs as permissive for all to anon, authenticated using (true);
create policy "Allow admin full access jobs" on public.jobs as permissive for all to anon, authenticated using (true);
create policy "Allow auth read" on public.partner_applications as permissive for select to authenticated using (true);
create policy "Allow public insert" on public.partner_applications as permissive for insert to public with check (true);
create policy "Allow admin full access to quotes" on public.partner_quotations as permissive for all to authenticated using (true);
create policy "Allow partners to manage own quotes" on public.partner_quotations as permissive for all to authenticated using ((partner_id IN ( SELECT partners.id
   FROM partners
  WHERE (partners.email = (auth.jwt() ->> 'email'::text)))));
create policy "Allow admin full access partners" on public.partners as permissive for all to anon, authenticated using (true);
create policy "Allow public insert partners" on public.partners as permissive for insert to anon with check (true);
create policy "Partners can update own record" on public.partners as permissive for update to authenticated using ((email = (auth.jwt() ->> 'email'::text)));
create policy "Partners can view own record" on public.partners as permissive for select to authenticated using ((email = (auth.jwt() ->> 'email'::text)));
create policy "Allow public inserts on payments" on public.payments as permissive for insert to anon with check (true);
create policy "Allow public reads on payments" on public.payments as permissive for select to anon using (true);
create policy "Allow admin full access to quotation_items" on public.quotation_items as permissive for all to anon, authenticated using (true);
create policy "Allow admin full access to quotations" on public.quotations as permissive for all to anon, authenticated using (true);
create policy "Allow admin full access reviews" on public.reviews as permissive for all to anon, authenticated using (true);
create policy "Allow public read reviews" on public.reviews as permissive for select to anon using (true);
create policy "Allow admin full access" on public.service_requests as permissive for all to authenticated using (true);
create policy "Allow partners to view own requests" on public.service_requests as permissive for select to authenticated using ((partner_id IN ( SELECT partners.id
   FROM partners
  WHERE (partners.email = (auth.jwt() ->> 'email'::text)))));
create policy "Allow admin full access to services" on public.services as permissive for all to anon, authenticated using (true);
create policy "Allow admin full access to supplier_bookings" on public.supplier_bookings as permissive for all to anon, authenticated using (true);
-- Privileges (optional): grant truncate, trigger, references on all tables in schema public to anon, authenticated;
commit;
