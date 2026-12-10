-- A short, common search can stop after finding enough recent matches.
-- This also serves the unfiltered patient directory under its existing RLS.
create index patients_active_recent_idx on public.patients (updated_at desc)
where archived_at is null;
