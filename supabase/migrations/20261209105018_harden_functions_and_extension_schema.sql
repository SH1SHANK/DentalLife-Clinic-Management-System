-- Applied to project ivuxbezewdyteqzeizvx on 2026-12-09 (recorded here for reproducibility).
-- 1) btree_gist is not a public-API extension; keep it out of the exposed schema.
--    Database search_path already includes the extensions schema.
create schema if not exists extensions;
alter extension btree_gist set schema extensions;
comment on extension btree_gist is 'Moved out of public; reachable via the extensions schema on search_path.';

-- 2) SECURITY DEFINER functions default to EXECUTE for PUBLIC. Trigger functions
--    need no API privileges, and helpers should only be callable by signed-in users.
do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
  loop
    execute format(
      'revoke execute on function %s from public, anon, authenticated',
      fn.signature
    );
  end loop;
end
$$;

-- RLS predicates used by policies, and the one RPC the app calls, stay available.
grant execute on function public.current_clinic_access() to authenticated, service_role;
grant execute on function public.is_active_clinic_member() to authenticated, service_role;
grant execute on function public.is_clinic_admin() to authenticated, service_role;
grant execute on function public.is_super_admin() to authenticated, service_role;
