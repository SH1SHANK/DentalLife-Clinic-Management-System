begin;
select plan(10);

delete from vault.secrets where name in (
  'dentallife_project_url', 'dentallife_google_worker_secret', 'dentallife_patient_file_worker_secret'
);
select vault.create_secret('http://127.0.0.1:1', 'dentallife_project_url');
select vault.create_secret('synthetic', 'dentallife_google_worker_secret');
select vault.create_secret('synthetic', 'dentallife_patient_file_worker_secret');

delete from internal.google_calendar_sync_jobs;
delete from internal.patient_file_deletions;

create function pg_temp.run_cron_command(job_name text)
returns void language plpgsql as $$
begin
  execute (select command from cron.job where jobname = job_name);
end;
$$;

create function pg_temp.worker_dispatches(worker text)
returns integer language sql as $$
  select count(*)::int from net.http_request_queue
  where split_part(url, '/functions/v1/', 2) = worker
    and headers ->> 'x-request-id' is not null;
$$;

select pg_temp.run_cron_command('dentallife-google-calendar-sync');
select is(pg_temp.worker_dispatches('google-calendar-worker'), 0, 'empty Calendar queue leaves pg_net idle');
select pg_temp.run_cron_command('dentallife-patient-file-cleanup');
select is(pg_temp.worker_dispatches('patient-file-cleanup'), 0, 'empty file queue leaves pg_net idle');

insert into internal.google_calendar_connections (id, account_email, encrypted_refresh_token, token_iv, backoff_until)
values (1, 'calendar@example.test', 'synthetic', 'synthetic', now() + interval '5 minutes');
insert into internal.google_calendar_sync_jobs (appointment_id, revision, operation, available_at)
select id, 10001, 'sync', now() from public.appointments order by id limit 1;

select pg_temp.run_cron_command('dentallife-google-calendar-sync');
select is(pg_temp.worker_dispatches('google-calendar-worker'), 0, 'Calendar backoff suppresses eligible work dispatch');

update internal.google_calendar_connections set backoff_until = null;
update internal.google_calendar_sync_jobs set locked_until = now() + interval '3 minutes';
select pg_temp.run_cron_command('dentallife-google-calendar-sync');
select is(pg_temp.worker_dispatches('google-calendar-worker'), 0, 'live Calendar leases suppress dispatch');

update internal.google_calendar_sync_jobs set locked_until = now() - interval '1 second';
select pg_temp.run_cron_command('dentallife-google-calendar-sync');
select is(pg_temp.worker_dispatches('google-calendar-worker'), 1, 'expired Calendar leases still dispatch');

insert into internal.patient_file_deletions (file_id, patient_id, storage_path, status, available_at, locked_until)
select gen_random_uuid(), id, 'phase10-synthetic-file.pdf', 'processing', now(), now() + interval '3 minutes'
from public.patients order by id limit 1;
select pg_temp.run_cron_command('dentallife-patient-file-cleanup');
select is(pg_temp.worker_dispatches('patient-file-cleanup'), 0, 'live file leases suppress dispatch');

update internal.patient_file_deletions set locked_until = now() - interval '1 second';
select pg_temp.run_cron_command('dentallife-patient-file-cleanup');
select is(pg_temp.worker_dispatches('patient-file-cleanup'), 1, 'expired file leases still dispatch');

update internal.patient_file_deletions set status = 'pending', available_at = now() + interval '5 minutes';
select pg_temp.run_cron_command('dentallife-patient-file-cleanup');
select is(pg_temp.worker_dispatches('patient-file-cleanup'), 1, 'future retries wait for their due time');

select is((select count(*)::int from internal.worker_telemetry
           where event = 'scheduler_dispatched' and occurred_at = transaction_timestamp()),
  0, 'routine scheduler success is not duplicated in application telemetry');

set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
select is(public.record_worker_telemetry('test', 'routine_success'), null::uuid,
  'the database discards routine success telemetry from older deployed workers');

select * from finish();
rollback;
