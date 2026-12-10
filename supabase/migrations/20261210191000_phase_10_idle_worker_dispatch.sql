-- Keep the existing schedules and claim functions. Only enqueue HTTP work when
-- the same due-time and lease predicates used by the claim can match a job.
select cron.alter_job(jobid, command := $command$
  select internal.invoke_google_calendar_worker()
  where exists (
    select 1 from internal.google_calendar_connections c
    where c.id = 1 and c.status = 'connected'
      and (c.backoff_until is null or c.backoff_until <= now())
  ) and exists (
    select 1 from internal.google_calendar_sync_jobs j
    where j.available_at <= now()
      and (j.locked_until is null or j.locked_until < now())
  );
$command$)
from cron.job where jobname = 'dentallife-google-calendar-sync';

select cron.alter_job(jobid, command := $command$
  select internal.invoke_patient_file_cleanup_worker()
  where exists (
    select 1 from internal.patient_file_deletions j
    where j.status in ('pending', 'processing')
      and j.available_at <= now()
      and (j.locked_until is null or j.locked_until < now())
  );
$command$)
from cron.job where jobname = 'dentallife-patient-file-cleanup';
