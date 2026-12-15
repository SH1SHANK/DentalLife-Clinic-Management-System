-- Support requests: allow staff to read back their own rows.
--
-- The submit call uses insert().select() returning, which requires
-- a SELECT policy under RLS. Scope stays tight: only rows the
-- caller filed (staff_id = auth.uid()). Developer triage of all
-- rows remains dashboard/service-role only.

create policy support_requests_select_own on public.support_requests
  for select to authenticated
  using (staff_id = auth.uid());
