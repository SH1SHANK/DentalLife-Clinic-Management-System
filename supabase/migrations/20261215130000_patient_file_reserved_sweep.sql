-- Hourly sweep of abandoned upload reservations.
--
-- An interrupted upload leaves a 'reserved' patient_files row whose
-- presigned PUT never confirmed (see
-- 20261213183032_patient_file_reserved_cleanup.sql for the owner-driven
-- discard path). Staging objects expire via the bucket staging/
-- lifecycle rule; this job removes the stale rows themselves so they
-- stop appearing as resumable uploads. Finalized/archived/deletion
-- rows are never touched.

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'dentallife-patient-file-reserved-sweep',
      '17 * * * *',
      $cmd$
        delete from public.patient_files
        where upload_status = 'reserved'
          and created_at < now() - interval '24 hours'
      $cmd$
    );
  end if;
exception when others then
  null;
end;
$$;
