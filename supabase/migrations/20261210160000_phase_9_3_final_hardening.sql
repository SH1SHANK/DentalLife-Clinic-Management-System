-- Phase 9.3 Final Hardening: Database-side grace period and pagination safety.
--
-- Enforces minimum grace period at authoritative database boundary.
-- Adds deterministic pagination for reconciliation scans.

-- 1) Enforce 60-minute minimum grace period at database boundary ------------
create or replace function public.list_expired_patient_file_reservations(
  p_grace_minutes integer default 4320,
  p_limit integer default 50
)
returns table (
  file_id uuid,
  patient_id uuid,
  storage_path text,
  reserved_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();
  
  -- Enforce 60-minute minimum grace period at database boundary
  -- This is the authoritative check; edge function check is defense-in-depth
  return query
    select pf.id, pf.patient_id, pf.storage_path, pf.reserved_at
    from public.patient_files pf
    where pf.upload_status = 'reserved'
      and pf.reserved_at < now() - make_interval(mins => greatest(60, coalesce(p_grace_minutes, 4320)))
    order by pf.reserved_at, pf.id
    limit greatest(1, least(coalesce(p_limit, 50), 200));
end;
$$;

revoke execute on function public.list_expired_patient_file_reservations(integer, integer) from public, anon, authenticated;
grant execute on function public.list_expired_patient_file_reservations(integer, integer) to service_role;

-- 2) Add deterministic pagination with cursor for reconciliation -----------
-- This function returns a cursor for the next scan
create or replace function public.list_expired_patient_file_reservations_paginated(
  p_grace_minutes integer default 4320,
  p_limit integer default 50,
  p_cursor_reserved_at timestamptz default null,
  p_cursor_id uuid default null
)
returns table (
  file_id uuid,
  patient_id uuid,
  storage_path text,
  reserved_at timestamptz,
  has_more boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();
  
  -- Fetch one extra to determine if there are more results
  return query
    with results as (
      select 
        pf.id,
        pf.patient_id,
        pf.storage_path,
        pf.reserved_at
      from public.patient_files pf
      where pf.upload_status = 'reserved'
        and pf.reserved_at < now() - make_interval(mins => greatest(60, coalesce(p_grace_minutes, 4320)))
        and (
          p_cursor_reserved_at is null
          or (pf.reserved_at, pf.id) > (p_cursor_reserved_at, coalesce(p_cursor_id, '00000000-0000-0000-0000-000000000000'::uuid))
        )
      order by pf.reserved_at, pf.id
      limit greatest(1, least(coalesce(p_limit, 50), 200)) + 1
    )
    select
      r.id,
      r.patient_id,
      r.storage_path,
      r.reserved_at,
      (row_number() over ()) > p_limit as has_more
    from results r
    limit p_limit;
end;
$$;

revoke execute on function public.list_expired_patient_file_reservations_paginated(integer, integer, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.list_expired_patient_file_reservations_paginated(integer, integer, timestamptz, uuid) to service_role;

-- 3) Document pagination and grace period enforcement ----------------------
comment on function public.list_expired_patient_file_reservations(integer, integer) is
  'Lists expired patient file reservations. Enforces 60-minute minimum grace period at database boundary. Default grace period: 3 days (4320 minutes). Bounded to 200 items max.';

comment on function public.list_expired_patient_file_reservations_paginated(integer, integer, timestamptz, uuid) is
  'Paginated version of list_expired_patient_file_reservations. Returns has_more flag for deterministic pagination. Use (reserved_at, id) as cursor for next page.';
