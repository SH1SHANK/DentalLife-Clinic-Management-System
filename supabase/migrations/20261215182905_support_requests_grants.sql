-- Support requests: table privileges for the authenticated role.
-- RLS policies alone are not enough for PostgREST — without these
-- grants every insert fails with 42501 permission denied.
grant select, insert on public.support_requests to authenticated;
