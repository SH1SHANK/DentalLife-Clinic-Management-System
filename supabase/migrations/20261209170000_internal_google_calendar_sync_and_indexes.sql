-- Phase 5: Isolate Google Calendar integration into `internal` schema,
-- add worker fencing, narrowly scoped service_role RPCs, transactional staff RPCs,
-- and validated FK/queue indexes.

-- 1) Move Google Calendar tables into non-exposed `internal` schema
alter table public.google_calendar_connections set schema internal;
alter table public.google_calendar_oauth_states set schema internal;
alter table public.google_calendar_sync_jobs set schema internal;

revoke all on
  internal.google_calendar_connections,
  internal.google_calendar_oauth_states,
  internal.google_calendar_sync_jobs
from public, anon, authenticated, service_role;

-- Replace hardcoded email check with general valid-email check
alter table internal.google_calendar_connections
  drop constraint if exists google_calendar_connections_account_email_check,
  add constraint google_calendar_connections_account_email_valid
    check (char_length(btrim(account_email)) between 5 and 254 and account_email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$');

-- Add operation binding to OAuth states
alter table internal.google_calendar_oauth_states
  add column if not exists operation text not null default 'connect'
    check (operation in ('connect', 'reconnect'));

-- Add worker fencing token to sync jobs
alter table internal.google_calendar_sync_jobs
  add column if not exists worker_token uuid;

-- Drop redundant index and align queue index with actual claim predicate
drop index if exists internal.google_calendar_sync_jobs_appointment_idx;
drop index if exists internal.google_calendar_sync_jobs_ready_idx;
create index if not exists google_calendar_sync_jobs_claim_idx
  on internal.google_calendar_sync_jobs (available_at, created_at, id);

-- 2) Move queue/trigger functions to `internal` and fix reinstatement handling
drop trigger if exists appointments_google_sync_queue on public.appointments;
drop trigger if exists patients_email_google_sync_queue on public.patients;

drop function if exists public.claim_google_calendar_sync_jobs(integer);
drop function if exists public.enqueue_google_calendar_sync(uuid, text);
drop function if exists public.retry_google_calendar_sync(uuid);
drop function if exists public.queue_appointment_google_sync();
drop function if exists public.queue_patient_email_google_sync();

create or replace function internal.enqueue_google_calendar_sync(
  p_appointment_id uuid,
  p_operation text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_revision bigint;
begin
  update public.appointments
  set google_sync_revision = google_sync_revision + 1,
      google_sync_status = 'pending',
      google_sync_error = null
  where id = p_appointment_id
  returning google_sync_revision into v_revision;

  if v_revision is null then
    return;
  end if;

  insert into internal.google_calendar_sync_jobs (appointment_id, revision, operation)
  values (p_appointment_id, v_revision, p_operation);
end;
$$;

revoke execute on function internal.enqueue_google_calendar_sync(uuid, text) from public, anon, authenticated;

create or replace function internal.queue_appointment_google_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform internal.enqueue_google_calendar_sync(
      new.id,
      case when new.status = 'cancelled' then 'cancel' else 'sync' end
    );
  elsif old.status is distinct from new.status and new.status = 'cancelled' then
    perform internal.enqueue_google_calendar_sync(new.id, 'cancel');
  elsif old.status is distinct from new.status and old.status in ('cancelled', 'no_show') and new.status = 'scheduled' then
    -- Reinstating a cancelled/no_show appointment re-syncs it to Google Calendar
    perform internal.enqueue_google_calendar_sync(new.id, 'sync');
  elsif new.status = 'scheduled' and (
       old.patient_id is distinct from new.patient_id
    or old.start_at is distinct from new.start_at
    or old.end_at is distinct from new.end_at
  ) then
    perform internal.enqueue_google_calendar_sync(new.id, 'sync');
  end if;
  return new;
end;
$$;

revoke execute on function internal.queue_appointment_google_sync() from public, anon, authenticated;

create trigger appointments_google_sync_queue
  after insert or update on public.appointments
  for each row execute function internal.queue_appointment_google_sync();

create or replace function internal.queue_patient_email_google_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appointment record;
begin
  if old.email is not distinct from new.email then
    return new;
  end if;

  for v_appointment in
    select a.id
    from public.appointments a
    where a.patient_id = new.id
      and a.status = 'scheduled'
      and (
        a.google_event_id is not null
        or exists (
          select 1 from internal.google_calendar_sync_jobs j
          where j.appointment_id = a.id
        )
      )
  loop
    perform internal.enqueue_google_calendar_sync(v_appointment.id, 'sync');
  end loop;
  return new;
end;
$$;

revoke execute on function internal.queue_patient_email_google_sync() from public, anon, authenticated;

create trigger patients_email_google_sync_queue
  after update on public.patients
  for each row execute function internal.queue_patient_email_google_sync();

create or replace function internal.invoke_google_calendar_worker()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'dentallife_project_url' limit 1;
  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'dentallife_google_worker_secret' limit 1;

  if v_url is null or v_secret is null then
    return;
  end if;

  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/google-calendar-worker',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
end;
$$;

revoke execute on function internal.invoke_google_calendar_worker() from public, anon, authenticated;

-- Update existing cron job to call internal.invoke_google_calendar_worker() if present
do $$
begin
  if exists (select 1 from cron.job where jobid = 1) then
    perform cron.alter_job(1, command := 'select internal.invoke_google_calendar_worker();');
  end if;
exception when others then
  null;
end;
$$;

drop function if exists public.invoke_google_calendar_worker();

-- 3) Helper to assert service_role inside service-only RPCs
create or replace function internal.assert_service_role()
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_claims_role text := current_setting('request.jwt.claims', true)::jsonb ->> 'role';
begin
  if coalesce(v_claims_role, '') <> 'service_role' then
    raise insufficient_privilege using message = 'service_role required';
  end if;
end;
$$;

revoke execute on function internal.assert_service_role() from public, anon, authenticated;
grant execute on function internal.assert_service_role() to service_role;

-- 4) Narrowly scoped service_role-only RPCs for Google Calendar integration
create or replace function public.claim_google_calendar_sync_jobs(p_limit integer default 10)
returns table (
  id uuid,
  appointment_id uuid,
  revision bigint,
  operation text,
  attempts integer,
  worker_token uuid
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();

  return query
  with ready as (
    select j.id
    from internal.google_calendar_sync_jobs j
    where j.available_at <= now()
      and (j.locked_until is null or j.locked_until < now())
    order by j.available_at, j.created_at, j.id
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 10), 25))
  )
  update internal.google_calendar_sync_jobs j
  set attempts = j.attempts + 1,
      locked_until = now() + interval '3 minutes',
      worker_token = gen_random_uuid()
  from ready
  where j.id = ready.id
  returning j.id, j.appointment_id, j.revision, j.operation, j.attempts, j.worker_token;
end;
$$;

create or replace function public.complete_google_calendar_sync_job(
  p_job_id uuid,
  p_worker_token uuid,
  p_appointment_id uuid,
  p_revision bigint,
  p_status text,
  p_event_id text default null,
  p_calendar_id text default null,
  p_synced_at timestamptz default now(),
  p_sync_error text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted uuid;
begin
  perform internal.assert_service_role();

  delete from internal.google_calendar_sync_jobs j
  where j.id = p_job_id
    and j.worker_token = p_worker_token
  returning j.id into v_deleted;

  if v_deleted is null then
    -- Lease expired or stolen by another worker
    return false;
  end if;

  if p_status = 'cancelled' then
    update public.appointments
    set google_sync_status = 'cancelled',
        google_synced_at = p_synced_at,
        google_sync_error = null
    where id = p_appointment_id
      and google_sync_revision = p_revision;
  else
    update public.appointments
    set google_event_id = coalesce(p_event_id, google_event_id),
        google_calendar_id = coalesce(p_calendar_id, google_calendar_id),
        google_sync_status = 'synced',
        google_synced_at = p_synced_at,
        google_sync_error = p_sync_error
    where id = p_appointment_id
      and google_sync_revision = p_revision;
  end if;

  update internal.google_calendar_connections
  set last_synced_at = p_synced_at,
      last_error = null
  where id = 1;

  return true;
end;
$$;

create or replace function public.reschedule_google_calendar_sync_job(
  p_job_id uuid,
  p_worker_token uuid,
  p_available_at timestamptz,
  p_last_error text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated uuid;
begin
  perform internal.assert_service_role();

  update internal.google_calendar_sync_jobs
  set available_at = p_available_at,
      locked_until = null,
      worker_token = null,
      last_error = p_last_error
  where id = p_job_id
    and worker_token = p_worker_token
  returning id into v_updated;

  return v_updated is not null;
end;
$$;

create or replace function public.fail_google_calendar_sync_job(
  p_job_id uuid,
  p_worker_token uuid,
  p_appointment_id uuid,
  p_revision bigint,
  p_error text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted uuid;
begin
  perform internal.assert_service_role();

  delete from internal.google_calendar_sync_jobs j
  where j.id = p_job_id
    and j.worker_token = p_worker_token
  returning j.id into v_deleted;

  if v_deleted is null then
    return false;
  end if;

  update public.appointments
  set google_sync_status = 'failed',
      google_sync_error = p_error
  where id = p_appointment_id
    and google_sync_revision = p_revision;

  update internal.google_calendar_connections
  set last_error = p_error
  where id = 1;

  return true;
end;
$$;

create or replace function public.drop_stale_google_calendar_sync_job(
  p_job_id uuid,
  p_worker_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted uuid;
begin
  perform internal.assert_service_role();

  delete from internal.google_calendar_sync_jobs j
  where j.id = p_job_id
    and j.worker_token = p_worker_token
  returning j.id into v_deleted;

  return v_deleted is not null;
end;
$$;

create or replace function public.retry_google_calendar_sync(p_appointment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();

  perform internal.enqueue_google_calendar_sync(
    p_appointment_id,
    case when (select a.status from public.appointments a where a.id = p_appointment_id) = 'cancelled'
      then 'cancel' else 'sync' end
  );
end;
$$;

create or replace function public.get_google_calendar_connection(p_include_secret boolean default false)
returns table (
  account_email text,
  status text,
  last_synced_at timestamptz,
  last_error text,
  encrypted_refresh_token text,
  token_iv text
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
    c.account_email,
    c.status,
    c.last_synced_at,
    c.last_error,
    case when p_include_secret then c.encrypted_refresh_token else null end,
    case when p_include_secret then c.token_iv else null end
  from internal.google_calendar_connections c
  where c.id = 1;
end;
$$;

create or replace function public.upsert_google_calendar_connection(
  p_account_email text,
  p_encrypted_refresh_token text,
  p_token_iv text,
  p_actor_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();

  insert into internal.google_calendar_connections (
    id, account_email, encrypted_refresh_token, token_iv, status, last_error
  )
  values (
    1, lower(btrim(p_account_email)), p_encrypted_refresh_token, p_token_iv, 'connected', null
  )
  on conflict (id) do update
  set account_email = excluded.account_email,
      encrypted_refresh_token = excluded.encrypted_refresh_token,
      token_iv = excluded.token_iv,
      status = 'connected',
      last_error = null;

  perform internal.log_audit_event(
    p_actor_id,
    'admin',
    'google_calendar_connected',
    'google_calendar_connections',
    '1',
    jsonb_build_object('account_email', lower(btrim(p_account_email)))
  );
end;
$$;

create or replace function public.delete_google_calendar_connection(p_actor_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();

  delete from internal.google_calendar_connections where id = 1;

  perform internal.log_audit_event(
    p_actor_id,
    'admin',
    'google_calendar_disconnected',
    'google_calendar_connections',
    '1',
    '{}'::jsonb
  );
end;
$$;

create or replace function public.mark_google_calendar_connection_expired(p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();

  update internal.google_calendar_connections
  set status = 'expired',
      last_error = p_error
  where id = 1;
end;
$$;

create or replace function public.create_google_calendar_oauth_state(
  p_state_hash text,
  p_user_id uuid,
  p_operation text,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();

  delete from internal.google_calendar_oauth_states where expires_at < now();

  insert into internal.google_calendar_oauth_states (state_hash, user_id, operation, expires_at)
  values (p_state_hash, p_user_id, coalesce(p_operation, 'connect'), p_expires_at);
end;
$$;

create or replace function public.consume_google_calendar_oauth_state(
  p_state_hash text,
  p_operation text default 'connect'
)
returns table (user_id uuid, operation text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();

  return query
  delete from internal.google_calendar_oauth_states s
  where s.state_hash = p_state_hash
    and s.operation = coalesce(p_operation, 'connect')
    and s.expires_at > now()
  returning s.user_id, s.operation;
end;
$$;

-- Revoke from PUBLIC/anon/authenticated and grant ONLY to service_role
do $$
declare
  v_sig text;
  v_sigs text[] := array[
    'public.claim_google_calendar_sync_jobs(integer)',
    'public.complete_google_calendar_sync_job(uuid, uuid, uuid, bigint, text, text, text, timestamptz, text)',
    'public.reschedule_google_calendar_sync_job(uuid, uuid, timestamptz, text)',
    'public.fail_google_calendar_sync_job(uuid, uuid, uuid, bigint, text)',
    'public.drop_stale_google_calendar_sync_job(uuid, uuid)',
    'public.retry_google_calendar_sync(uuid)',
    'public.get_google_calendar_connection(boolean)',
    'public.upsert_google_calendar_connection(text, text, text, uuid)',
    'public.delete_google_calendar_connection(uuid)',
    'public.mark_google_calendar_connection_expired(text)',
    'public.create_google_calendar_oauth_state(text, uuid, text, timestamptz)',
    'public.consume_google_calendar_oauth_state(text, text)'
  ];
begin
  foreach v_sig in array v_sigs loop
    execute format('revoke execute on function %s from public, anon, authenticated', v_sig);
    execute format('grant execute on function %s to service_role', v_sig);
  end loop;
end;
$$;

-- 5) Transactional service_role-only RPCs for staff provisioning & access requests
create or replace function public.provision_staff_tx(
  p_user_id uuid,
  p_full_name text,
  p_designation text,
  p_actor_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform internal.assert_service_role();

  insert into public.users (id, full_name, designation)
  values (p_user_id, btrim(p_full_name), nullif(btrim(p_designation), ''))
  on conflict (id) do update
  set full_name = excluded.full_name,
      designation = coalesce(excluded.designation, public.users.designation);

  insert into public.clinic_members (clinic_id, user_id, role, status)
  values ('00000000-0000-0000-0000-000000000001'::uuid, p_user_id, 'staff', 'active')
  on conflict (user_id) do nothing;

  perform internal.log_audit_event(
    p_actor_id,
    'admin',
    'staff_provisioned',
    'clinic_members',
    p_user_id::text,
    '{}'::jsonb
  );
end;
$$;

create or replace function public.set_staff_role_tx(
  p_target_user_id uuid,
  p_next_role text,
  p_actor_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prev_role text;
begin
  perform internal.assert_service_role();

  if p_next_role not in ('admin', 'staff') then
    raise exception 'Invalid target role %', p_next_role;
  end if;

  select role into v_prev_role
  from public.clinic_members
  where user_id = p_target_user_id
  for update;

  if not found then
    raise exception 'Clinic member not found';
  end if;
  if v_prev_role = 'super_admin' then
    raise exception 'The Super Admin account cannot be modified';
  end if;

  if v_prev_role is distinct from p_next_role then
    update public.clinic_members
    set role = p_next_role
    where user_id = p_target_user_id;

    perform internal.log_audit_event(
      p_actor_id,
      'super_admin',
      'staff_role_changed',
      'clinic_members',
      p_target_user_id::text,
      jsonb_build_object('from', v_prev_role, 'to', p_next_role)
    );
  end if;

  return p_next_role;
end;
$$;

create or replace function public.set_staff_status_tx(
  p_target_user_id uuid,
  p_next_status text,
  p_actor_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.clinic_members%rowtype;
begin
  perform internal.assert_service_role();

  if p_next_status not in ('active', 'deactivated') then
    raise exception 'Invalid status %', p_next_status;
  end if;

  select * into v_row
  from public.clinic_members
  where user_id = p_target_user_id
  for update;

  if not found then
    raise exception 'Clinic member not found';
  end if;
  if v_row.role = 'super_admin' then
    raise exception 'The Super Admin account cannot be deactivated';
  end if;

  update public.clinic_members
  set status = p_next_status,
      deactivated_at = case when p_next_status = 'deactivated' then now() else null end,
      deactivated_by = case when p_next_status = 'deactivated' then p_actor_id else null end
  where user_id = p_target_user_id;

  perform internal.log_audit_event(
    p_actor_id,
    'admin',
    case when p_next_status = 'deactivated' then 'staff_deactivated' else 'staff_reactivated' end,
    'clinic_members',
    p_target_user_id::text,
    '{}'::jsonb
  );

  return p_next_status;
end;
$$;

revoke execute on function public.provision_staff_tx(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.provision_staff_tx(uuid, text, text, uuid) to service_role;

revoke execute on function public.set_staff_role_tx(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.set_staff_role_tx(uuid, text, uuid) to service_role;

revoke execute on function public.set_staff_status_tx(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.set_staff_status_tx(uuid, text, uuid) to service_role;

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
    join auth.users au on au.id = cm.user_id
    where lower(au.email) = lower(btrim(p_email))
  );
end;
$$;

create or replace function public.list_clinic_directory_service()
returns table (
  id uuid,
  full_name text,
  email text,
  phone text,
  designation text,
  avatar_url text,
  role text,
  status text,
  created_at timestamptz,
  last_login_at timestamptz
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
    u.id,
    u.full_name,
    lower(au.email) as email,
    u.phone,
    u.designation,
    u.avatar_url,
    cm.role,
    cm.status,
    u.created_at,
    u.last_login_at
  from public.clinic_members cm
  join public.users u on u.id = cm.user_id
  join auth.users au on au.id = cm.user_id
  where cm.clinic_id = '00000000-0000-0000-0000-000000000001'::uuid
  order by u.created_at asc;
end;
$$;

revoke execute on function public.has_clinic_member_email(text) from public, anon, authenticated;
grant execute on function public.has_clinic_member_email(text) to service_role;

revoke execute on function public.list_clinic_directory_service() from public, anon, authenticated;
grant execute on function public.list_clinic_directory_service() to service_role;

-- 6) Justified FK indexes (skipping access_requests.clinic_id which is constant single-clinic)
create index if not exists access_requests_reviewed_by_idx
  on public.access_requests (reviewed_by)
  where reviewed_by is not null;

create index if not exists clinic_members_deactivated_by_idx
  on public.clinic_members (deactivated_by)
  where deactivated_by is not null;

create index if not exists patient_files_visit_patient_idx
  on public.patient_files (visit_id, patient_id)
  where visit_id is not null;

create index if not exists visits_appointment_patient_idx
  on public.visits (appointment_id, patient_id)
  where appointment_id is not null;
