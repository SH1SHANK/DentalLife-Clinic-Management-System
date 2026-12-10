#!/usr/bin/env bash
set -euo pipefail

if [ -z "${SUPABASE_STACK:-}" ]; then
  echo 'Set SUPABASE_STACK to a disposable, canonically seeded local stack.' >&2
  exit 1
fi

rows=${1:-10000}
if [[ ! $rows =~ ^[0-9]{1,6}$ ]] || (( 10#$rows < 1 || 10#$rows > 100000 )); then
  echo 'Pass a synthetic patient count from 1 through 100000.' >&2
  exit 1
fi
rows=$((10#$rows))

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=scripts/lib/local-supabase.sh
source "$script_dir/lib/local-supabase.sh"
resolve_local_supabase
if [ -z "$DB_URL" ]; then
  echo 'Install psql and use the loopback database URL for the named stack.' >&2
  exit 1
fi

psql "$DB_URL" -X -v ON_ERROR_STOP=1 -v rows="$rows" <<'SQL'
begin;
set local statement_timeout = '120s';

insert into auth.users (id, email, email_confirmed_at)
values ('7c100000-0000-4000-8000-000000000001', 'phase10-staff@example.com', now());
insert into public.users (id, full_name)
values ('7c100000-0000-4000-8000-000000000001', 'Phase 10 Synthetic Staff');
insert into public.clinic_members (clinic_id, user_id, role, status)
values ('00000000-0000-0000-0000-000000000001', '7c100000-0000-4000-8000-000000000001', 'staff', 'active');

insert into public.patients (op_number, full_name, phone, phone_secondary, email, created_at, updated_at)
select 'PHASE10-' || lpad(n::text, 6, '0'),
       case when n = 1 then 'Phase 10 Calendula' else 'Phase 10 Synthetic Patient ' || n end,
       '9900' || lpad(n::text, 6, '0'),
       case when n % 5 = 0 then '9800' || lpad(n::text, 6, '0') end,
       'phase10-patient-' || n || '@example.com',
       '2026-01-01'::timestamptz + n * interval '1 minute',
       '2026-01-01'::timestamptz + n * interval '1 minute'
from generate_series(1, :rows) generated(n);

-- Bulk fixtures can leave pending entries and allocated pages from previous
-- runs. Rebuild the benchmark indexes inside the rollback boundary.
select format('reindex index %s;', index_id)
from unnest(array[
  to_regclass('public.patients_active_substring_idx'),
  to_regclass('public.patients_active_recent_idx')
]) indexes(index_id)
where index_id is not null
\gexec

analyze public.patients;

select to_regprocedure('public.search_active_patients(text,text,integer)') is not null as has_search_rpc
\gset

\if :has_search_rpc
  select index_id, pg_relation_size(index_id) as bytes
  from unnest(array[
    to_regclass('public.patients_active_substring_idx'),
    to_regclass('public.patients_active_recent_idx')
  ]) indexes(index_id)
  where index_id is not null;
  \echo Equivalent inner query plan as the owner, outside the RPC timing sample
  explain (analyze, buffers)
  select id, op_number, full_name, age_years, sex, phone, phone_secondary, email, created_at, updated_at
  from public.patients
  where archived_at is null
    and (full_name ilike '%Calendula%' or op_number ilike '%Calendula%'
      or phone ilike '%Calendula%' or phone_secondary ilike '%Calendula%')
  order by updated_at desc
  limit 20;
\endif

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"7c100000-0000-4000-8000-000000000001"}';

select count(*) as visible_patients from public.patients where archived_at is null;

\if :has_search_rpc
  prepare directory_search(text) as
    select id, op_number, full_name, age_years, sex, phone, phone_secondary, created_at, updated_at
    from public.search_active_patients($1, $1, 20)
    order by updated_at desc;
\else
  prepare directory_search(text) as
  select id, op_number, full_name, age_years, sex, phone, phone_secondary, created_at, updated_at
  from public.patients
  where archived_at is null
    and (full_name ilike $1 or op_number ilike $1 or phone ilike $1 or phone_secondary ilike $1)
  order by updated_at desc
  limit 20;
\endif

\echo Selective match, after one warmup
execute directory_search('%Calendula%');
explain (analyze, buffers) execute directory_search('%Calendula%');
explain (analyze, buffers) execute directory_search('%Calendula%');
explain (analyze, buffers) execute directory_search('%Calendula%');

\echo Short, common substring
explain (analyze, buffers) execute directory_search('%10%');

\echo Recent active patients without a search term
explain (analyze, buffers)
select id, op_number, full_name, age_years, sex, phone, phone_secondary, created_at, updated_at
from public.patients where archived_at is null order by updated_at desc limit 20;

rollback;
SQL
