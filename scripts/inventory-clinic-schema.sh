#!/usr/bin/env bash
set -euo pipefail

if [ -z "${SUPABASE_STACK:-}" ]; then
  echo 'Set SUPABASE_STACK to a disposable local stack.' >&2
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

psql "$DB_URL" -Xq --csv -v ON_ERROR_STOP=1 <<'SQL'
with relations as (
  select c.oid, n.nspname as schema, c.relname as name, c.relkind
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'internal')
)
select case r.relkind when 'r' then 'table' else 'view' end as kind,
       r.schema, r.name as object, '' as detail
from relations r where r.relkind in ('r', 'v')
union all
select 'column', r.schema, r.name || '.' || a.attname, format_type(a.atttypid, a.atttypmod)
from relations r join pg_attribute a on a.attrelid = r.oid
where r.relkind in ('r', 'v') and a.attnum > 0 and not a.attisdropped
union all
select 'routine', n.nspname, p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
       case when p.prosecdef then 'security definer' else 'security invoker' end
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'internal')
union all
select 'constraint', r.schema, r.name || '.' || c.conname, pg_get_constraintdef(c.oid)
from relations r join pg_constraint c on c.conrelid = r.oid
union all
select 'index', r.schema, r.name, pg_get_indexdef(r.oid)
from relations r where r.relkind = 'i'
union all
select 'trigger', r.schema, r.name || '.' || t.tgname, pg_get_triggerdef(t.oid)
from relations r join pg_trigger t on t.tgrelid = r.oid where not t.tgisinternal
union all
select 'policy', schemaname, tablename || '.' || policyname, cmd || ' ' || roles::text
from pg_policies where schemaname in ('public', 'internal', 'storage')
union all
select 'cron', 'cron', jobname, schedule
from cron.job where jobname like 'dentallife-%'
order by kind, schema, object;
SQL
