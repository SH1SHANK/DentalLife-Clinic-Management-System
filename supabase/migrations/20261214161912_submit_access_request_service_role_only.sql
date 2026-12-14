-- Production readiness PR-14 (prepared 2026-12-14, NOT YET APPLIED):
-- restrict submit_access_request EXECUTE to service_role.
--
-- The only caller is the submit-access-request Edge Function, which now
-- calls the RPC via the service-role client (see
-- supabase/functions/submit-access-request/index.ts). Revoking anon and
-- authenticated EXECUTE removes the public definer-function surface the
-- Supabase security advisor flags, without changing behaviour for the
-- Edge Function path (quota checks inside the RPC are unchanged).
--
-- RELEASE COORDINATION: apply this migration and deploy the updated Edge
-- Function together, in the same release window. Applying the migration
-- alone breaks public access requests (the currently deployed function
-- calls with the anon key); deploying the function alone is safe but
-- leaves the grant in place until this migration lands.
-- Apply at release time via the Supabase CLI against the linked project
-- (`supabase migration up`) so the recorded version matches this filename,
-- or via Supabase MCP and rename this file to the returned version.
revoke execute on function public.submit_access_request(text, text, text) from anon, authenticated;
grant execute on function public.submit_access_request(text, text, text) to service_role;
