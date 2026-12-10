drop function internal.prune_worker_telemetry(integer, integer);

create function internal.prune_worker_telemetry()
returns void
language sql
set search_path = ''
as $$
  delete from internal.worker_telemetry
  where occurred_at < now() - interval '48 hours';

  delete from cron.job_run_details r
  using cron.job j
  where j.jobid = r.jobid
    and j.jobname in (
      'dentallife-google-calendar-sync',
      'dentallife-patient-file-cleanup',
      'dentallife-patient-file-reconciliation',
      'dentallife-prune-worker-telemetry'
    )
    and r.start_time < now() - interval '48 hours';
$$;

revoke execute on function internal.prune_worker_telemetry() from public, anon, authenticated;

select cron.alter_job(
  jobid, schedule := '15 * * * *', command := 'select internal.prune_worker_telemetry();'
)
from cron.job where jobname = 'dentallife-prune-worker-telemetry';

select internal.prune_worker_telemetry();
