-- Phase 9.4: Backend Observability, Telemetry, Diagnostics, and Resilience.
-- Run with: supabase test db (isolated local stack only).

begin;
select plan(21);

-- Fixtures
insert into auth.users (id, email, email_confirmed_at) values
  ('94000000-0000-4000-8000-000000000001', 'p94.staff@example.test', now()),
  ('94000000-0000-4000-8000-000000000002', 'p94.admin@example.test', now());

insert into public.users (id, full_name) values
  ('94000000-0000-4000-8000-000000000001', 'P94 Staff'),
  ('94000000-0000-4000-8000-000000000002', 'P94 Admin');

insert into public.clinic_members (clinic_id, user_id, role, status) values
  ('00000000-0000-0000-0000-000000000001', '94000000-0000-4000-8000-000000000001', 'staff', 'active'),
  ('00000000-0000-0000-0000-000000000001', '94000000-0000-4000-8000-000000000002', 'admin', 'active');

-- 1) Least-privilege isolation on operational telemetry
set local role authenticated;
set local request.jwt.claims to '{"sub":"94000000-0000-4000-8000-000000000002","role":"authenticated"}';

select throws_ok(
  $$select * from internal.worker_telemetry$$,
  '42501', null, 'authenticated cannot read internal.worker_telemetry');

select throws_ok(
  $$select public.record_worker_telemetry('test', 'evt')$$,
  '42501', null, 'authenticated cannot call record_worker_telemetry');

-- 2) Telemetry sanitization / redaction & separation from clinical audit_logs
reset role;
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';

select public.record_worker_telemetry(
  'patient-file-cleanup',
  'fault_injection_test',
  'warn',
  'req-94-redact',
  'failed',
  42,
  'storage_error',
  '{"token":"secret-tok","email":"a@b.test","diagnosis":"caries","safe_count":3}'::jsonb
) as tel_id \gset

reset role;
select is(
  (select metrics->>'token' from internal.worker_telemetry where id = :'tel_id'::uuid),
  '[redacted]', 'telemetry redacts token field');
select is(
  (select metrics->>'email' from internal.worker_telemetry where id = :'tel_id'::uuid),
  '[redacted]', 'telemetry redacts email field');
select is(
  (select metrics->>'diagnosis' from internal.worker_telemetry where id = :'tel_id'::uuid),
  '[redacted]', 'telemetry redacts clinical diagnosis field');
select is(
  (select (metrics->>'safe_count')::int from internal.worker_telemetry where id = :'tel_id'::uuid),
  3, 'telemetry preserves safe numeric metrics');
select is(
  (select count(*)::int from internal.audit_logs where action = 'fault_injection_test'),
  0, 'operational telemetry is kept separate from clinical audit_logs');

-- 3) Bounded retention pruning
insert into internal.worker_telemetry (component, event, severity, occurred_at)
values ('test', 'old_telemetry', 'info', now() - interval '49 hours'),
       ('test', 'recent_telemetry', 'info', now() - interval '47 hours');

select internal.prune_worker_telemetry();
select is((select count(*)::int from internal.worker_telemetry where event = 'old_telemetry'),
  0, 'worker telemetry older than 48 hours is removed');
select is((select count(*)::int from internal.worker_telemetry where event = 'recent_telemetry'),
  1, 'worker telemetry inside the 48-hour window is available');

-- 4) Missing Vault configuration observable for Google Calendar scheduler
delete from vault.secrets where name in ('dentallife_project_url', 'dentallife_google_worker_secret');
select internal.invoke_google_calendar_worker();
select ok(
  (
    select count(*)::int from internal.worker_telemetry
    where component = 'cron-scheduler'
      and event = 'scheduler_skipped_missing_vault_config'
      and error_class = 'missing_vault_config'
      and metrics->>'worker' = 'google-calendar-worker'
  ) >= 1,
  'google calendar scheduler records missing vault config in worker_telemetry');

-- 5) Expired lease recovery + bounded jittered backoff + terminal failure & diagnostics
insert into public.patients (id, op_number, full_name, phone, created_at)
values ('94000000-0000-4000-8000-000000000010', 'P94-001', 'P94 Patient', '+1 555-9400', now());

insert into public.patient_files (
  id, patient_id, category, original_file_name, storage_path, mime_type, file_size,
  upload_status, uploaded_by, operation_id, finalized_at
) values (
  '94000000-0000-4000-8000-000000000011', '94000000-0000-4000-8000-000000000010',
  'document', 'p94.pdf', '94000000-0000-4000-8000-000000000010/94000000-0000-4000-8000-000000000011.pdf',
  'application/pdf', 100, 'finalized', '94000000-0000-4000-8000-000000000002',
  '94000000-0000-4000-8000-000000000012', now() - interval '1 day'
);
update public.patient_files set upload_status = 'deletion_pending'
where id = '94000000-0000-4000-8000-000000000011';

insert into internal.patient_file_deletions (
  id, file_id, patient_id, storage_path, requested_by, reason,
  status, attempts, locked_until, worker_token, available_at
) values (
  '94000000-0000-4000-8000-000000000013',
  '94000000-0000-4000-8000-000000000011',
  '94000000-0000-4000-8000-000000000010',
  '94000000-0000-4000-8000-000000000010/94000000-0000-4000-8000-000000000011.pdf',
  '94000000-0000-4000-8000-000000000002',
  'p94 fault test',
  'processing',
  4,
  now() - interval '10 minutes',
  gen_random_uuid(),
  now() - interval '10 minutes'
);

set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';

-- Diagnostics detects expired lease before reclaim (as authenticated admin)
set local role authenticated;
set local request.jwt.claims to '{"sub":"94000000-0000-4000-8000-000000000002","role":"authenticated"}';
select ok(
  (public.get_operational_diagnostics()->'active_alerts')::text
    like '%EXPIRED_LEASES_DETECTED%',
  'diagnostics surfaces EXPIRED_LEASES_DETECTED alert');

-- Reclaim expired lease and fail on attempt 5 -> terminal failed
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';
select id as claimed_id, worker_token as claimed_tok
from public.claim_patient_file_deletion_jobs(1)
where id = '94000000-0000-4000-8000-000000000013'::uuid \gset

select is(
  public.fail_patient_file_deletion_job(:'claimed_id'::uuid, :'claimed_tok'::uuid, 'injected storage 503'),
  true, 'fail_patient_file_deletion_job accepts reclaimed worker token');

set local role authenticated;
set local request.jwt.claims to '{"sub":"94000000-0000-4000-8000-000000000002","role":"authenticated"}';
select ok(
  (public.get_operational_diagnostics()->'active_alerts')::text
    like '%TERMINAL_DELETION_FAILURES%',
  'diagnostics surfaces TERMINAL_DELETION_FAILURES alert after 5th failure');

-- Recovery via retry_failed_patient_file_deletion clears terminal failure alert
set local role authenticated;
set local request.jwt.claims to '{"sub":"94000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(
  public.retry_failed_patient_file_deletion(:'claimed_id'::uuid),
  true, 'admin can recover terminal deletion job');

set local role authenticated;
set local request.jwt.claims to '{"sub":"94000000-0000-4000-8000-000000000002","role":"authenticated"}';
select ok(
  (public.get_operational_diagnostics()->'active_alerts')::text
    not like '%TERMINAL_DELETION_FAILURES%',
  'TERMINAL_DELETION_FAILURES alert clears after recovery');

-- 6) Diagnostics authorization & secret non-exposure
set local request.jwt.claims to '{"role":"authenticated"}';
select throws_ok(
  $$select public.get_operational_diagnostics()$$,
  'PT403', null, 'get_operational_diagnostics rejects null actor');

set local request.jwt.claims to '{"sub":"94000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok(
  $$select public.get_operational_diagnostics()$$,
  'PT403', null, 'get_operational_diagnostics rejects non-admin staff');

set local request.jwt.claims to '{"sub":"94000000-0000-4000-8000-000000000002","role":"authenticated"}';
select ok(
  (public.get_operational_diagnostics()->'vault_config'->>'google_calendar_ready')::boolean = false,
  'diagnostics reports missing vault readiness without exposing secrets');

reset role;
select ok(not has_function_privilege('anon', 'public.get_operational_diagnostics()', 'execute'),
  'anonymous callers have no diagnostics RPC grant');
insert into internal.worker_telemetry (component, event, severity, occurred_at)
values ('test', 'stale_diagnostics_event', 'warn', now() - interval '73 hours');
set local role authenticated;
set local request.jwt.claims = '{"sub":"94000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok('select public.get_operational_diagnostics()', 'PT403', null,
  'direct diagnostics denies authenticated staff');
set local request.jwt.claims = '{"sub":"94000000-0000-4000-8000-000000000002","role":"authenticated"}';
select ok((public.get_operational_diagnostics()->'recent_telemetry')::text not like '%stale_diagnostics_event%',
  'direct diagnostics excludes stale telemetry even if physical pruning has not run');

reset role;
select * from finish();
rollback;
