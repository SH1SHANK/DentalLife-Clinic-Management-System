-- Phase 10.1: Radical Architectural Simplification
--
-- 1. Drop obsolete RPC overloads and dead routines (verified unused).
-- 2. Replace submit-access-request Edge Function with database-native
--    public.submit_clinic_access_request(text, text, text).
-- 3. Add authenticated public.change_clinic_staff(uuid, text) sharing
--    internal.change_clinic_staff(uuid, uuid, text) with admin_change_staff.
-- 4. Remove unused cursor_text / cursor_offset columns from
--    internal.patient_file_reconciliation_state.

-- 1) Drop obsolete overloads & dead routines --------------------------------
drop function if exists public.complete_google_calendar_sync_job(
  uuid, uuid, uuid, bigint, text, text, text, timestamptz, text
);
drop function if exists public.reschedule_google_calendar_sync_job(
  uuid, uuid, timestamptz, text
);
drop function if exists public.fail_google_calendar_sync_job(
  uuid, uuid, uuid, bigint, text
);
drop function if exists public.list_clinic_directory();
drop function if exists public.get_audit_logs(integer);
drop function if exists public.effective_age_years(public.patients);
drop function if exists public.has_clinic_member_email(text);
drop function if exists public.list_expired_patient_file_reservations(integer, integer);

create or replace function public.get_operational_diagnostics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_role text;
  v_has_url boolean := false;
  v_has_google_secret boolean := false;
  v_has_file_secret boolean := false;
  v_missing_vault text[] := array[]::text[];
  v_gc_conn jsonb;
  v_gc_queue jsonb;
  v_pf_queue jsonb;
  v_pf_recon jsonb;
  v_schedulers jsonb;
  v_http_delivery jsonb;
  v_recent_telemetry jsonb;
  v_alerts jsonb := '[]'::jsonb;
  v_gc_depth integer := 0;
  v_gc_expired integer := 0;
  v_pf_depth integer := 0;
  v_pf_expired integer := 0;
  v_pf_terminal integer := 0;
  v_http_failures integer := 0;
begin
  if v_actor_id is null then
    raise sqlstate 'PT403' using message = 'Active clinic authorization required.';
  end if;

  select m.role into v_role
  from public.clinic_members m
  join auth.users u on u.id = m.user_id
  where m.user_id = v_actor_id
    and m.clinic_id = '00000000-0000-0000-0000-000000000001'
    and m.status = 'active'
    and m.role in ('admin', 'super_admin')
    and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= clock_timestamp());

  if v_role is null then
    raise sqlstate 'PT403' using message = 'Active clinic authorization required.';
  end if;

  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'dentallife_project_url' and nullif(btrim(decrypted_secret), '') is not null
  ) into v_has_url;
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'dentallife_google_worker_secret' and nullif(btrim(decrypted_secret), '') is not null
  ) into v_has_google_secret;
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'dentallife_patient_file_worker_secret' and nullif(btrim(decrypted_secret), '') is not null
  ) into v_has_file_secret;

  if not v_has_url then
    v_missing_vault := array_append(v_missing_vault, 'dentallife_project_url');
  end if;
  if not v_has_google_secret then
    v_missing_vault := array_append(v_missing_vault, 'dentallife_google_worker_secret');
  end if;
  if not v_has_file_secret then
    v_missing_vault := array_append(v_missing_vault, 'dentallife_patient_file_worker_secret');
  end if;

  select coalesce(
    (select jsonb_build_object(
      'status', c.status,
      'generation', c.generation,
      'backoff_until', c.backoff_until,
      'last_synced_at', c.last_synced_at,
      'last_error', c.last_error
    ) from internal.google_calendar_connections c where c.id = 1),
    jsonb_build_object('status', 'not_connected', 'generation', null, 'backoff_until', null, 'last_synced_at', null, 'last_error', null)
  ) into v_gc_conn;

  select
    count(*)::int,
    count(*) filter (where j.locked_until is not null and j.locked_until < now())::int
  into v_gc_depth, v_gc_expired
  from internal.google_calendar_sync_jobs j;

  select jsonb_build_object(
    'queue_depth', v_gc_depth,
    'oldest_pending_at', (select min(j.available_at) from internal.google_calendar_sync_jobs j),
    'expired_leases', v_gc_expired
  ) into v_gc_queue;

  select
    count(*) filter (where d.status in ('pending', 'processing'))::int,
    count(*) filter (where d.status = 'processing' and d.locked_until is not null and d.locked_until < now())::int,
    count(*) filter (where d.status = 'failed')::int
  into v_pf_depth, v_pf_expired, v_pf_terminal
  from internal.patient_file_deletions d;

  select jsonb_build_object(
    'queue_depth', v_pf_depth,
    'processing_count', (select count(*)::int from internal.patient_file_deletions d where d.status = 'processing'),
    'oldest_pending_at', (select min(d.available_at) from internal.patient_file_deletions d where d.status = 'pending'),
    'expired_leases', v_pf_expired,
    'terminal_failures', v_pf_terminal
  ) into v_pf_queue;

  select coalesce(
    (select jsonb_agg(jsonb_build_object(
      'scan_key', s.scan_key,
      'cursor_reserved_at', s.cursor_reserved_at,
      'cursor_id', s.cursor_id,
      'last_run_at', s.last_run_at,
      'last_completed_at', s.last_completed_at
    )) from internal.patient_file_reconciliation_state s),
    '[]'::jsonb
  ) into v_pf_recon;

  select coalesce(
    (select jsonb_agg(jsonb_build_object(
      'jobname', j.jobname,
      'schedule', j.schedule,
      'active', j.active,
      'last_status', (
        select r.status from cron.job_run_details r
        where r.jobid = j.jobid
        order by r.start_time desc
        limit 1
      ),
      'last_run_at', (
        select r.start_time from cron.job_run_details r
        where r.jobid = j.jobid
        order by r.start_time desc
        limit 1
      )
    ) order by j.jobname)
    from cron.job j
    where j.jobname like 'dentallife-%'),
    '[]'::jsonb
  ) into v_schedulers;

  select count(*)::int into v_http_failures
  from net._http_response r
  where r.created >= now() - interval '24 hours'
    and (r.error_msg is not null or coalesce(r.status_code, 0) >= 400 or r.status_code is null);

  select jsonb_build_object(
    'total_24h', (select count(*)::int from net._http_response r where r.created >= now() - interval '24 hours'),
    'failures_24h', v_http_failures,
    'latest_status_code', (select r.status_code from net._http_response r order by r.id desc limit 1),
    'latest_created_at', (select r.created from net._http_response r order by r.id desc limit 1)
  ) into v_http_delivery;

  select coalesce(
    (select jsonb_agg(jsonb_build_object(
      'occurred_at', t.occurred_at,
      'component', t.component,
      'event', t.event,
      'severity', t.severity,
      'request_id', t.request_id,
      'outcome', t.outcome,
      'duration_ms', t.duration_ms,
      'error_class', t.error_class,
      'metrics', t.metrics
    ) order by t.occurred_at desc)
    from (
      select * from internal.worker_telemetry
      where occurred_at >= now() - interval '48 hours'
      order by occurred_at desc
      limit 25
    ) t),
    '[]'::jsonb
  ) into v_recent_telemetry;

  if cardinality(v_missing_vault) > 0 then
    v_alerts := v_alerts || jsonb_build_array(jsonb_build_object(
      'code', 'MISSING_VAULT_CONFIG',
      'severity', 'warn',
      'component', 'cron-scheduler',
      'message', 'Missing Vault secrets: ' || array_to_string(v_missing_vault, ', ')
    ));
  end if;
  if v_pf_terminal > 0 then
    v_alerts := v_alerts || jsonb_build_array(jsonb_build_object(
      'code', 'TERMINAL_DELETION_FAILURES',
      'severity', 'error',
      'component', 'patient-file-cleanup',
      'message', format('%s patient file deletion job(s) in terminal failed state', v_pf_terminal)
    ));
  end if;
  if v_gc_expired > 0 or v_pf_expired > 0 then
    v_alerts := v_alerts || jsonb_build_array(jsonb_build_object(
      'code', 'EXPIRED_LEASES_DETECTED',
      'severity', 'warn',
      'component', 'workers',
      'message', format('Expired worker leases: google_calendar=%s, patient_file=%s', v_gc_expired, v_pf_expired)
    ));
  end if;
  if v_gc_conn->>'status' = 'expired' then
    v_alerts := v_alerts || jsonb_build_array(jsonb_build_object(
      'code', 'GOOGLE_CALENDAR_EXPIRED',
      'severity', 'error',
      'component', 'google-calendar-worker',
      'message', 'Google Calendar OAuth authorization expired or was revoked'
    ));
  elsif (v_gc_conn->>'backoff_until') is not null and (v_gc_conn->>'backoff_until')::timestamptz > now() then
    v_alerts := v_alerts || jsonb_build_array(jsonb_build_object(
      'code', 'GOOGLE_CALENDAR_BACKOFF_ACTIVE',
      'severity', 'warn',
      'component', 'google-calendar-worker',
      'message', 'Google Calendar worker is in connection-level backoff'
    ));
  end if;
  if v_http_failures > 0 then
    v_alerts := v_alerts || jsonb_build_array(jsonb_build_object(
      'code', 'SCHEDULER_HTTP_DELIVERY_FAILED',
      'severity', 'warn',
      'component', 'cron-scheduler',
      'message', format('%s scheduler HTTP delivery failure(s) in the last 24h', v_http_failures)
    ));
  end if;

  return jsonb_build_object(
    'generated_at', now(),
    'alert_thresholds', jsonb_build_object(
      'queue_depth_warn', 50,
      'oldest_pending_minutes_warn', 30,
      'expired_leases_warn', 1,
      'terminal_failures_warn', 1,
      'http_failures_24h_warn', 1
    ),
    'vault_config', jsonb_build_object(
      'google_calendar_ready', v_has_url and v_has_google_secret,
      'patient_files_ready', v_has_url and v_has_file_secret,
      'missing_keys', to_jsonb(v_missing_vault)
    ),
    'schedulers', v_schedulers,
    'http_delivery', v_http_delivery,
    'google_calendar', v_gc_conn || jsonb_build_object('queue', v_gc_queue),
    'patient_file_deletions', v_pf_queue,
    'patient_file_reconciliation', v_pf_recon,
    'recent_telemetry', v_recent_telemetry,
    'active_alerts', v_alerts
  );
end;
$$;

drop function if exists public.get_operational_diagnostics(uuid);

-- 2) Database-native public access-request submission ------------------------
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
  v_name text := btrim(coalesce(p_full_name, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_designation text := nullif(left(btrim(coalesce(p_designation, '')), 100), '');
  v_recent_count integer;
  v_confirmation constant text :=
    'Your access request has been submitted. The clinic administrator will review your request.';
begin
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    return jsonb_build_object(
      'outcome', 'validation',
      'message', 'Enter your full name (2 to 120 characters).'
    );
  end if;

  if char_length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return jsonb_build_object(
      'outcome', 'validation',
      'message', 'Enter a valid email address.'
    );
  end if;

  -- Global 5-minute ingress cap (20 requests)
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

-- 3) Authenticated staff role/status mutation sharing internal transaction ---
create or replace function internal.change_clinic_staff(
  p_actor_id uuid,
  p_target_id uuid,
  p_action text
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_actor text;
  v_target public.clinic_members%rowtype;
  v_next text;
  v_now timestamptz;
  v_rows integer;
  v_changed boolean := false;
begin
  perform internal.lock_administrative_clinic_row();
  v_actor := internal.lock_clinic_actor(p_actor_id, p_target_id, true);

  select * into v_target from public.clinic_members
  where clinic_id = '00000000-0000-0000-0000-000000000001' and user_id = p_target_id;
  if not found then raise sqlstate 'PT404' using message = 'User not found.'; end if;
  if v_target.role = 'super_admin' then
    raise sqlstate 'PT400' using message = 'The Super Admin account cannot be modified or deactivated.';
  end if;
  if p_target_id = p_actor_id then
    raise sqlstate 'PT400' using message = 'You cannot modify your own role or account status.';
  end if;

  if p_action in ('promote_to_admin', 'demote_to_staff') then
    if v_actor <> 'super_admin' then
      raise sqlstate 'PT403' using message = 'Super Admin access required';
    end if;
    v_next := case p_action when 'promote_to_admin' then 'admin' else 'staff' end;
    if v_target.role is distinct from v_next then
      update public.clinic_members set role = v_next where id = v_target.id;
      perform internal.log_audit_event(
        p_actor_id, v_actor, 'staff_role_changed',
        'clinic_members', p_target_id::text,
        jsonb_build_object('from', v_target.role, 'to', v_next)
      );
    end if;
    return jsonb_build_object('updated', true, 'role', v_next);
  end if;

  if p_action is null or p_action not in ('deactivate', 'reactivate') then
    raise sqlstate 'PT400' using message = 'Valid action and user ID are required.';
  end if;
  if v_target.role = 'admin' and v_actor <> 'super_admin' then
    raise sqlstate 'PT403' using message = 'Only Super Admin can deactivate or reactivate Admin accounts.';
  end if;

  v_now := clock_timestamp();
  v_next := case p_action when 'deactivate' then 'deactivated' else 'active' end;

  if v_next = 'deactivated' and v_target.status <> v_next then
    update public.clinic_members
    set status = v_next, deactivated_at = v_now, deactivated_by = p_actor_id
    where id = v_target.id;
    v_changed := true;
  end if;

  update auth.users
  set banned_until = case when v_next = 'deactivated'
    then greatest(banned_until, v_now + interval '876000 hours') else null end
  where id = p_target_id and deleted_at is null
    and (case when v_next = 'deactivated'
      then banned_until is null or banned_until <= v_now or v_target.status <> v_next
      else banned_until is not null end);
  get diagnostics v_rows = row_count;
  v_changed := v_changed or v_rows > 0;

  if not exists (select 1 from auth.users where id = p_target_id and deleted_at is null) then
    raise sqlstate 'PT409' using message = 'The member has no usable Auth account.';
  end if;

  if v_next = 'active' and v_target.status <> v_next then
    update public.clinic_members
    set status = v_next, deactivated_at = null, deactivated_by = null
    where id = v_target.id;
    v_changed := true;
  end if;

  if v_changed then
    perform internal.log_audit_event(
      p_actor_id, v_actor,
      case v_next when 'active' then 'staff_reactivated' else 'staff_deactivated' end,
      'clinic_members', p_target_id::text,
      jsonb_build_object('from', v_target.status, 'to', v_next, 'auth_ban_synchronized', true)
    );
  end if;

  return jsonb_build_object('updated', true, 'status', v_next);
end;
$$;

revoke execute on function internal.change_clinic_staff(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.admin_change_staff(
  p_actor_id uuid,
  p_target_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();
  return internal.change_clinic_staff(p_actor_id, p_target_id, p_action);
end;
$$;

revoke execute on function public.admin_change_staff(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_change_staff(uuid, uuid, text) to service_role;

create or replace function public.change_clinic_staff(
  p_target_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
begin
  if v_actor_id is null then
    raise sqlstate 'PT403' using message = 'Active clinic authorization required.';
  end if;
  return internal.change_clinic_staff(v_actor_id, p_target_id, p_action);
end;
$$;

revoke execute on function public.change_clinic_staff(uuid, text) from public, anon;
grant execute on function public.change_clinic_staff(uuid, text) to authenticated;

-- 4) Remove unused columns from internal.patient_file_reconciliation_state --
drop function if exists public.get_patient_file_reconciliation_state(text);
drop function if exists public.save_patient_file_reconciliation_state(text, timestamptz, uuid, text, integer, boolean);

alter table internal.patient_file_reconciliation_state
  drop column if exists cursor_text,
  drop column if exists cursor_offset;

create or replace function public.get_patient_file_reconciliation_state(
  p_scan_key text
)
returns table (
  scan_key text,
  cursor_reserved_at timestamptz,
  cursor_id uuid,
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
      s.last_run_at,
      s.last_completed_at
    from internal.patient_file_reconciliation_state s
    where s.scan_key = p_scan_key;
end;
$$;

create or replace function public.save_patient_file_reconciliation_state(
  p_scan_key text,
  p_cursor_reserved_at timestamptz default null,
  p_cursor_id uuid default null,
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
revoke execute on function public.save_patient_file_reconciliation_state(text, timestamptz, uuid, boolean) from public, anon, authenticated;
grant execute on function public.get_patient_file_reconciliation_state(text) to service_role;
grant execute on function public.save_patient_file_reconciliation_state(text, timestamptz, uuid, boolean) to service_role;
