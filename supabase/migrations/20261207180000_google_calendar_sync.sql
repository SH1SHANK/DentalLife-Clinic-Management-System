-- Durable Google Calendar synchronization for the single-dentist clinic.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;
revoke all on schema net from public, anon, authenticated;
revoke all on all tables in schema net from public, anon, authenticated;
revoke all on all sequences in schema net from public, anon, authenticated;

alter table public.appointments
  add column google_event_id text,
  add column google_calendar_id text,
  add column google_sync_status text,
  add column google_synced_at timestamptz,
  add column google_sync_error text,
  add column google_sync_revision bigint not null default 0,
  add constraint appointments_google_sync_status_check
    check (google_sync_status is null or google_sync_status in ('pending', 'synced', 'failed', 'cancelled'));

create table public.google_calendar_connections (
  id smallint primary key default 1 check (id = 1),
  account_email text not null check (lower(account_email) = 'cloud.dentallife@gmail.com'),
  encrypted_refresh_token text not null,
  token_iv text not null,
  status text not null default 'connected' check (status in ('connected', 'expired')),
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.google_calendar_oauth_states (
  state_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.google_calendar_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  revision bigint not null,
  operation text not null check (operation in ('sync', 'cancel')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  locked_until timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (appointment_id, revision)
);

create index google_calendar_sync_jobs_ready_idx
  on public.google_calendar_sync_jobs (available_at, created_at)
  where locked_until is null;
create index google_calendar_sync_jobs_appointment_idx
  on public.google_calendar_sync_jobs (appointment_id, revision);

alter table public.google_calendar_connections enable row level security;
alter table public.google_calendar_oauth_states enable row level security;
alter table public.google_calendar_sync_jobs enable row level security;
revoke all on public.google_calendar_connections,
  public.google_calendar_oauth_states,
  public.google_calendar_sync_jobs from public, anon, authenticated;
grant all on public.google_calendar_connections,
  public.google_calendar_oauth_states,
  public.google_calendar_sync_jobs to service_role;

create or replace function public.enqueue_google_calendar_sync(
  p_appointment_id uuid,
  p_operation text
) returns void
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

  insert into public.google_calendar_sync_jobs (appointment_id, revision, operation)
  values (p_appointment_id, v_revision, p_operation);
end;
$$;
revoke all on function public.enqueue_google_calendar_sync(uuid, text) from public, anon, authenticated;
grant execute on function public.enqueue_google_calendar_sync(uuid, text) to service_role;

create or replace function public.queue_appointment_google_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.enqueue_google_calendar_sync(new.id, case when new.status = 'cancelled' then 'cancel' else 'sync' end);
  elsif old.status is distinct from new.status and new.status = 'cancelled' then
    perform public.enqueue_google_calendar_sync(new.id, 'cancel');
  elsif old.patient_id is distinct from new.patient_id
     or old.start_at is distinct from new.start_at
     or old.end_at is distinct from new.end_at then
    perform public.enqueue_google_calendar_sync(new.id, 'sync');
  end if;
  return new;
end;
$$;

create trigger appointments_google_sync_queue
  after insert or update of patient_id, start_at, end_at, status on public.appointments
  for each row execute function public.queue_appointment_google_sync();
revoke all on function public.queue_appointment_google_sync() from public, anon, authenticated;

create or replace function public.queue_patient_email_google_sync()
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
          select 1 from public.google_calendar_sync_jobs j
          where j.appointment_id = a.id
        )
      )
  loop
    perform public.enqueue_google_calendar_sync(v_appointment.id, 'sync');
  end loop;
  return new;
end;
$$;

create trigger patients_email_google_sync_queue
  after update of email on public.patients
  for each row execute function public.queue_patient_email_google_sync();
revoke all on function public.queue_patient_email_google_sync() from public, anon, authenticated;

create or replace function public.claim_google_calendar_sync_jobs(p_limit integer default 10)
returns setof public.google_calendar_sync_jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise insufficient_privilege using message = 'service role required';
  end if;

  return query
  with ready as (
    select j.id
    from public.google_calendar_sync_jobs j
    where j.available_at <= now()
      and (j.locked_until is null or j.locked_until < now())
    order by j.created_at, j.id
    for update skip locked
    limit greatest(1, least(p_limit, 25))
  )
  update public.google_calendar_sync_jobs j
  set attempts = j.attempts + 1,
      locked_until = now() + interval '3 minutes'
  from ready
  where j.id = ready.id
  returning j.*;
end;
$$;
revoke all on function public.claim_google_calendar_sync_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_google_calendar_sync_jobs(integer) to service_role;

create or replace function public.retry_google_calendar_sync(p_appointment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise insufficient_privilege using message = 'service role required';
  end if;

  perform public.enqueue_google_calendar_sync(
    p_appointment_id,
    case when (select a.status from public.appointments a where a.id = p_appointment_id) = 'cancelled'
      then 'cancel' else 'sync' end
  );
end;
$$;
revoke all on function public.retry_google_calendar_sync(uuid) from public, anon, authenticated;
grant execute on function public.retry_google_calendar_sync(uuid) to service_role;

create or replace function public.invoke_google_calendar_worker()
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
revoke all on function public.invoke_google_calendar_worker() from public, anon, authenticated;

select cron.schedule(
  'dentallife-google-calendar-sync',
  '* * * * *',
  'select public.invoke_google_calendar_worker();'
);
