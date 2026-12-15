-- Administration visibility for the reserved-upload sweep: latest
-- pg_cron run for the sweep job, admin/super-admin only. The sweep is
-- pure SQL (no Vault/net workers), so this is observability only.

create or replace function public.file_cleanup_status()
returns table (last_run_at timestamptz, last_status text, active boolean)
language sql stable security definer set search_path = ''
as $$
  select r.start_time, r.status, j.active
  from cron.job j
  left join lateral (
    select d.start_time, d.status
    from cron.job_run_details d
    where d.jobid = j.jobid
    order by d.start_time desc
    limit 1
  ) r on true
  where j.jobname = 'dentallife-patient-file-reserved-sweep'
    and internal.staff_role() in ('admin', 'super_admin')
$$;

revoke all on function public.file_cleanup_status() from public, anon;
grant execute on function public.file_cleanup_status() to authenticated;
