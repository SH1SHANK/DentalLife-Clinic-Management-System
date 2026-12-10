#!/usr/bin/env bash
# Phase 10.2: Atomicity of the anonymous access-request global rate limit.
#
# Seeds 19 recent requests (one below the 20-per-5-minutes cap), then fires
# ten concurrent anonymous submissions with distinct emails. With the
# count-then-insert sequence unguarded, several sessions could observe
# 19 < 20 and all insert. The advisory-locked implementation must admit
# exactly one and rate-limit the other nine. A second wave fires eight
# concurrent submissions for the same email and must insert exactly one row.
#
# Run: ./scripts/test-access-request-rate-limit.sh
# Requires: a running local Supabase stack (never a remote database).

set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib/local-supabase.sh
source "$SCRIPT_DIR/lib/local-supabase.sh"

SESSION_TIMEOUT="${SESSION_TIMEOUT:-90}"

resolve_local_supabase

echo "=== Phase 10.2 Access-Request Rate Limit Concurrency Suite ==="
echo ""

PASS_COUNT=0
FAIL_COUNT=0
pass() { echo "  PASS: $1"; PASS_COUNT=$((PASS_COUNT + 1)); }
fail() { echo "  FAIL: $1"; FAIL_COUNT=$((FAIL_COUNT + 1)); }

assert_eq() {
  local label="$1" expected="$2" actual="$3"
  if [ "$actual" = "$expected" ]; then
    pass "$label"
  else
    fail "$label (expected '$expected', got '$actual')"
  fi
}

WORK_DIR=$(mktemp -d)
trap 'rm -rf "$WORK_DIR"' EXIT

submit_anon() {
  local email="$1" outfile="$2"
  psql_run > "$outfile" 2>&1 <<SQL
begin;
set local role anon;
select lock_timeout from (select set_config('lock_timeout', '30s', true) as lock_timeout) s;
select (public.submit_clinic_access_request('Rate Limit Probe', '$email')->>'outcome');
commit;
SQL
}

cleanup_fixtures() {
  psql_run > /dev/null 2>&1 <<'SQL'
delete from public.access_requests where email like 'ratelimit102_%@example.test';
SQL
}

echo "Seed 19 recent requests (cap is 20 per 5 minutes)"
cleanup_fixtures
psql_run > "$WORK_DIR/seed.log" 2>&1 <<'SQL' || { cat "$WORK_DIR/seed.log"; echo "FIXTURE SETUP FAILED"; exit 1; }
insert into public.access_requests (full_name, email, status, requested_at)
select 'Rate Seed ' || g, 'ratelimit102_seed' || g || '@example.test', 'pending', now()
from generate_series(1, 19) as g;
SQL

echo "Fire 10 concurrent distinct-email submissions as anon"
pids=()
for i in $(seq 1 10); do
  submit_anon "ratelimit102_wave$i@example.test" "$WORK_DIR/wave$i.out" &
  pids+=($!)
done
for pid in "${pids[@]}"; do wait "$pid" || true; done

OK_COUNT=$(grep -l '^ok$' "$WORK_DIR"/wave*.out | wc -l | tr -d ' ')
RL_COUNT=$(grep -l '^rate_limited$' "$WORK_DIR"/wave*.out | wc -l | tr -d ' ')
ERROR_COUNT=$(grep -L -e '^ok$' -e '^rate_limited$' "$WORK_DIR"/wave*.out | wc -l | tr -d ' ')
TOTAL=$(sql "select count(*)::int from public.access_requests where requested_at >= now() - interval '5 minutes' and email like 'ratelimit102_%@example.test';")

assert_eq "exactly one concurrent submission admitted at 19/20" "1" "$OK_COUNT"
assert_eq "remaining nine concurrent submissions rate_limited" "9" "$RL_COUNT"
assert_eq "no concurrent submission errored" "0" "$ERROR_COUNT"
assert_eq "recent-row total stays at the cap of 20" "20" "$TOTAL"

echo "Fire 8 concurrent same-email submissions as anon (fresh window)"
cleanup_fixtures
pids=()
for i in $(seq 1 8); do
  submit_anon "ratelimit102_shared@example.test" "$WORK_DIR/shared$i.out" &
  pids+=($!)
done
for pid in "${pids[@]}"; do wait "$pid" || true; done

SHARED_ROWS=$(sql "select count(*)::int from public.access_requests where lower(email) = 'ratelimit102_shared@example.test';")
SHARED_OK=$(grep -l '^ok$' "$WORK_DIR"/shared*.out | wc -l | tr -d ' ')

assert_eq "concurrent same-email submissions insert exactly one row" "1" "$SHARED_ROWS"
assert_eq "all same-email submissions see the generic ok outcome" "8" "$SHARED_OK"

cleanup_fixtures

echo ""
echo "Results: $PASS_COUNT passed, $FAIL_COUNT failed"
[ "$FAIL_COUNT" -eq 0 ]
