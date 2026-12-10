#!/usr/bin/env bash
set -euo pipefail

if [ -z "${SUPABASE_STACK:-}" ]; then
  echo 'Set SUPABASE_STACK to a disposable, canonically seeded local stack.' >&2
  exit 1
fi

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=scripts/lib/local-supabase.sh
source "$script_dir/lib/local-supabase.sh"
resolve_local_supabase
if [ -z "$DB_URL" ]; then
  echo 'Install psql and use the loopback database URL for the named stack.' >&2
  exit 1
fi

psql "$DB_URL" -X -v ON_ERROR_STOP=1 <<'SQL'
begin;
set local statement_timeout = '60s';

insert into auth.users (id, email, email_confirmed_at)
values ('7c170000-0000-4000-8000-000000000001', 'phase10-workload-admin@example.com', now());
insert into public.users (id, full_name)
values ('7c170000-0000-4000-8000-000000000001', 'Phase 10 Synthetic Admin');
insert into public.clinic_members (clinic_id, user_id, role, status)
values ('00000000-0000-0000-0000-000000000001', '7c170000-0000-4000-8000-000000000001', 'admin', 'active');

insert into public.patients (id, op_number, full_name, email) values
  ('7c170000-0000-4000-8000-000000000010', 'PHASE10-VISIT-SELECTIVE', 'Phase 10 Visit Selective', 'phase10-visit-selective@example.com'),
  ('7c170000-0000-4000-8000-000000000011', 'PHASE10-VISIT-BACKGROUND', 'Phase 10 Visit Background', 'phase10-visit-background@example.com');

insert into public.appointments (patient_id, start_at, end_at, status)
select '7c170000-0000-4000-8000-000000000011',
  '2030-01-01T08:00:00Z'::timestamptz + n * interval '4 hours',
  '2030-01-01T08:30:00Z'::timestamptz + n * interval '4 hours', 'completed'
from generate_series(1, 10000) n;

insert into public.visits (patient_id, visited_at, chief_complaint)
select case when n <= 10 then '7c170000-0000-4000-8000-000000000010'::uuid
            else '7c170000-0000-4000-8000-000000000011'::uuid end,
       '2030-01-01'::timestamptz + n * interval '1 day', 'Synthetic workload'
from generate_series(1, 10000) n;

analyze public.appointments;
analyze public.visits;
analyze internal.google_calendar_sync_jobs;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"7c170000-0000-4000-8000-000000000001"}';

\echo Clinical visit summary retrieval (10 matches among 10,000 synthetic visits)
explain (analyze, buffers)
select id, visited_at from public.visits
where patient_id = '7c170000-0000-4000-8000-000000000010' order by visited_at desc;

\echo Appointment day range (six matches among 10,000 synthetic appointments)
explain (analyze, buffers)
select id, patient_id, start_at, end_at, status from public.appointments
where start_at >= '2030-01-03T00:00:00Z' and start_at < '2030-01-04T00:00:00Z'
order by start_at;

\echo Administrative membership
explain (analyze, buffers) select * from public.current_clinic_access();

select to_regprocedure('public.get_dashboard_snapshot(timestamptz,timestamptz,timestamptz,timestamptz,boolean)') is not null as has_snapshot
\gset
\if :has_snapshot
  \echo Dashboard aggregate with authenticated RLS
  explain (analyze, buffers)
  select public.get_dashboard_snapshot('2030-01-03', '2030-01-04', '2030-01-11', '2029-12-27', true);
\endif

reset role;
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
\echo File reconciliation (canonical seed with no expired reservations)
explain (analyze, buffers)
select * from public.list_expired_patient_file_reservations_paginated(4320, 200, null, null);

\echo Administrative diagnostics (synthetic Calendar queue)
explain (analyze, buffers)
select public.get_operational_diagnostics('7c170000-0000-4000-8000-000000000001');

reset role;
\echo Calendar candidate plan (same queue predicate and order as claim; no lease is taken)
explain (analyze, buffers)
select id from internal.google_calendar_sync_jobs
where available_at <= now() and (locked_until is null or locked_until < now())
order by available_at, created_at, id limit 10;

rollback;
SQL
