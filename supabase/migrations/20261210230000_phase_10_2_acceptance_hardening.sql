-- Phase 10.2: Final acceptance hardening and production-cutover compatibility.
--
-- 1. Harden public.submit_clinic_access_request:
--    - cheap raw-size guards run before normalization/regex work;
--    - an xact-scoped advisory lock makes the global 20-per-5-minutes cap
--      atomic under concurrent anonymous submissions (the previous
--      count-then-insert could be raced past the cap);
--    - indexes support the global count and the per-email recency probe so
--      anonymous calls stay bounded index scans as the table grows.
-- 2. Restore narrow compatibility wrappers for still-hosted Phase 9.4 Edge
--    entrypoints dropped in 20261210220000, so applying the Phase 10
--    migrations cannot break hosted functions before frontend cutover.
--    Each wrapper delegates to the current implementation and is retired
--    once the hosted entrypoint is redeployed or deleted (see
--    PHASE_10_REPORT.md).
-- 3. get_patient_file_reconciliation_state returns the superset shape the
--    hosted reconciliation worker selects (cursor_text/cursor_offset are
--    now constant null/0: the hosted caller never read them).

-- 1) Atomic, size-guarded anonymous access-request submission ----------------
create or replace function public.submit_clinic_access_request(
  p_full_name text,
  p_email text,
  p_designation text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_email text;
  v_designation text;
  v_recent_count integer;
  v_confirmation constant text :=
    'Your access request has been submitted. The clinic administrator will review your request.';
begin
  -- Raw-size guards first: never run trim/regex over unbounded input.
  if char_length(coalesce(p_full_name, '')) > 1000 then
    return jsonb_build_object(
      'outcome', 'validation',
      'message', 'Enter your full name (2 to 120 characters).'
    );
  end if;

  if char_length(coalesce(p_email, '')) > 254 then
    return jsonb_build_object(
      'outcome', 'validation',
      'message', 'Enter a valid email address.'
    );
  end if;

  if char_length(coalesce(p_designation, '')) > 1000 then
    return jsonb_build_object(
      'outcome', 'validation',
      'message', 'Enter a short designation.'
    );
  end if;

  v_name := btrim(coalesce(p_full_name, ''));
  v_email := lower(btrim(coalesce(p_email, '')));
  v_designation := nullif(left(btrim(coalesce(p_designation, '')), 100), '');

  if char_length(v_name) < 2 or char_length(v_name) > 120
     or v_name ~ '[[:cntrl:]]' then
    return jsonb_build_object(
      'outcome', 'validation',
      'message', 'Enter your full name (2 to 120 characters).'
    );
  end if;

  if char_length(v_email) < 3 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return jsonb_build_object(
      'outcome', 'validation',
      'message', 'Enter a valid email address.'
    );
  end if;

  -- Serialize the count-then-insert sequence across concurrent anonymous
  -- submissions so the global cap holds atomically. The lock is released at
  -- transaction end; through PostgREST each submission is one transaction.
  perform pg_advisory_xact_lock(hashtext('dentallife:submit_clinic_access_request'));

  select count(*)::int into v_recent_count
  from public.access_requests ar
  where ar.requested_at >= now() - interval '5 minutes';

  if v_recent_count >= 20 then
    return jsonb_build_object(
      'outcome', 'rate_limited',
      'message', 'Too many access requests right now. Please try again later.'
    );
  end if;

  -- Privacy-preserving short-circuit: never reveal existing members or pending requests
  if exists (
    select 1
    from public.clinic_members cm
    join auth.users u on u.id = cm.user_id
    where cm.clinic_id = '00000000-0000-0000-0000-000000000001'
      and lower(u.email) = v_email
      and u.deleted_at is null
  ) then
    return jsonb_build_object('outcome', 'ok', 'submitted', true, 'message', v_confirmation);
  end if;

  if exists (
    select 1 from public.access_requests ar
    where ar.clinic_id = '00000000-0000-0000-0000-000000000001'
      and lower(ar.email) = v_email
      and (ar.status = 'pending' or ar.requested_at >= now() - interval '15 minutes')
  ) then
    return jsonb_build_object('outcome', 'ok', 'submitted', true, 'message', v_confirmation);
  end if;

  begin
    insert into public.access_requests (full_name, email, designation, status)
    values (v_name, v_email, v_designation, 'pending');
  exception when unique_violation then
    null;
  end;

  return jsonb_build_object('outcome', 'ok', 'submitted', true, 'message', v_confirmation);
end;
$$;

revoke execute on function public.submit_clinic_access_request(text, text, text) from public;
grant execute on function public.submit_clinic_access_request(text, text, text) to anon, authenticated;

create index if not exists access_requests_requested_recent_idx
  on public.access_requests (requested_at desc);
create index if not exists access_requests_email_recent_idx
  on public.access_requests (lower(email), requested_at desc);

-- 2a) Hosted submit-access-request compatibility: has_clinic_member_email ----
create or replace function public.has_clinic_member_email(p_email text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();

  return exists (
    select 1
    from public.clinic_members cm
    join auth.users u on u.id = cm.user_id
    where cm.clinic_id = '00000000-0000-0000-0000-000000000001'
      and lower(u.email) = lower(btrim(coalesce(p_email, '')))
      and u.deleted_at is null
  );
end;
$$;

revoke execute on function public.has_clinic_member_email(text) from public, anon, authenticated;
grant execute on function public.has_clinic_member_email(text) to service_role;

-- 2b) Hosted operational-diagnostics compatibility: diagnostics by actor -----
create or replace function public.get_operational_diagnostics(p_actor_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  -- Retired-at-cutover wrapper for the hosted operational-diagnostics Edge
  -- Function. service_role asserted first, then the JWT-claims actor is set
  -- transaction-locally so the no-argument implementation applies its own
  -- active-admin, ban and deletion checks to p_actor_id.
  perform internal.assert_service_role();
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', p_actor_id, 'role', 'service_role')::text,
    true
  );
  return public.get_operational_diagnostics();
end;
$$;

revoke execute on function public.get_operational_diagnostics(uuid) from public, anon, authenticated;
grant execute on function public.get_operational_diagnostics(uuid) to service_role;

-- 2c) Hosted patient-file-reconciliation compatibility -----------------------
drop function if exists public.get_patient_file_reconciliation_state(text);

create function public.get_patient_file_reconciliation_state(
  p_scan_key text
)
returns table (
  scan_key text,
  cursor_reserved_at timestamptz,
  cursor_id uuid,
  cursor_text text,
  cursor_offset integer,
  last_run_at timestamptz,
  last_completed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();

  return query
    select
      s.scan_key,
      s.cursor_reserved_at,
      s.cursor_id,
      null::text,
      0,
      s.last_run_at,
      s.last_completed_at
    from internal.patient_file_reconciliation_state s
    where s.scan_key = p_scan_key;
end;
$$;

-- Single unified signature: PostgREST cannot resolve a 4-arg overload that
-- is a prefix of a defaulted 6-arg overload (PGRST203), so the current and
-- hosted callers share this one function. p_cursor_text/p_cursor_offset are
-- accepted for hosted signature compatibility and ignored (the hosted
-- caller never sets them); retire the parameters with the hosted worker.
drop function if exists public.save_patient_file_reconciliation_state(text, timestamptz, uuid, boolean);

create function public.save_patient_file_reconciliation_state(
  p_scan_key text,
  p_cursor_reserved_at timestamptz default null,
  p_cursor_id uuid default null,
  p_cursor_text text default null,
  p_cursor_offset integer default 0,
  p_completed boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();

  if p_scan_key is null or btrim(p_scan_key) = '' then
    raise exception 'Scan key is required';
  end if;

  insert into internal.patient_file_reconciliation_state (
    scan_key, cursor_reserved_at, cursor_id, last_run_at, last_completed_at, updated_at
  ) values (
    p_scan_key,
    case when p_completed then null else p_cursor_reserved_at end,
    case when p_completed then null else p_cursor_id end,
    now(),
    case when p_completed then now() else null end,
    now()
  )
  on conflict (scan_key) do update set
    cursor_reserved_at = case when p_completed then null else excluded.cursor_reserved_at end,
    cursor_id = case when p_completed then null else excluded.cursor_id end,
    last_run_at = now(),
    last_completed_at = case when p_completed then now() else internal.patient_file_reconciliation_state.last_completed_at end,
    updated_at = now();
end;
$$;

revoke execute on function public.get_patient_file_reconciliation_state(text) from public, anon, authenticated;
revoke execute on function public.save_patient_file_reconciliation_state(text, timestamptz, uuid, text, integer, boolean) from public, anon, authenticated;
-- (the former 4-arg overload was dropped above so PostgREST has one candidate)
grant execute on function public.get_patient_file_reconciliation_state(text) to service_role;
grant execute on function public.save_patient_file_reconciliation_state(text, timestamptz, uuid, text, integer, boolean) to service_role;
