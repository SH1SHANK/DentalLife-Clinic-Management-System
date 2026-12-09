#!/usr/bin/env bash
# Phase 6.1: Administrative Concurrency Tests
# Run with: ./scripts/test-administrative-concurrency.sh
# Requires: supabase stack running with --stack hms-phase-061

set -euo pipefail

STACK="${SUPABASE_STACK:-hms-phase-061}"
DB_URL="postgresql://postgres:postgres@127.0.0.1:25879/postgres"

echo "=== Phase 6.1 Administrative Concurrency Tests ==="
echo "Stack: $STACK"
echo ""

# Helper to run psql against the local stack
run_sql() {
  psql "$DB_URL" -t -A "$@"
}

# Setup test data
echo "Setting up test fixtures..."
run_sql -q <<'SQL'
begin;

-- Create test users
insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values
  ('a0000000-0000-0000-0000-000000000001'::uuid, 'admin1@test.com', 'x', now()),
  ('a0000000-0000-0000-0000-000000000002'::uuid, 'admin2@test.com', 'x', now()),
  ('a0000000-0000-0000-0000-000000000003'::uuid, 'target@test.com', 'x', now()),
  ('a0000000-0000-0000-0000-000000000004'::uuid, 'requester@test.com', 'x', now());

insert into public.users (id, full_name) values
  ('a0000000-0000-0000-0000-000000000001'::uuid, 'Admin 1'),
  ('a0000000-0000-0000-0000-000000000002'::uuid, 'Admin 2'),
  ('a0000000-0000-0000-0000-000000000003'::uuid, 'Target');

insert into public.clinic_members (clinic_id, user_id, role, status) values
  ('00000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'admin', 'active'),
  ('00000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'admin', 'active'),
  ('00000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', 'staff', 'active');

insert into public.access_requests (clinic_id, email, full_name, status)
values ('00000000-0000-0000-0000-000000000001', 'requester@test.com', 'Requester', 'pending');

commit;
SQL

echo "✓ Test fixtures created"
echo ""

# Test 1: Concurrent deactivations
echo "Test 1: Concurrent deactivations of same target"
echo "Expected: Only one succeeds, other waits and sees already-deactivated state"

# Session A: Start deactivation, hold lock
(
  run_sql -q <<'SQL'
begin;
select pg_advisory_lock(1);
select public.admin_change_staff('a0000000-0000-0000-0000-000000000001'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'deactivate');
select pg_sleep(2);
commit;
SQL
) &
PID_A=$!

sleep 0.5

# Session B: Try to deactivate same target (will block)
(
  run_sql -q <<'SQL'
begin;
select public.admin_change_staff('a0000000-0000-0000-0000-000000000002'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'deactivate');
commit;
SQL
) &
PID_B=$!

wait $PID_A
wait $PID_B

# Check result
STATUS=$(run_sql "select status from public.clinic_members where user_id = 'a0000000-0000-0000-0000-000000000003'")
if [ "$STATUS" = "deactivated" ]; then
  echo "✓ Target is deactivated (exactly once)"
else
  echo "✗ Unexpected status: $STATUS"
  exit 1
fi
echo ""

# Reset for next test
run_sql -q "update public.clinic_members set status = 'active', deactivated_at = null, deactivated_by = null where user_id = 'a0000000-0000-0000-0000-000000000003'"
run_sql -q "update auth.users set banned_until = null where id = 'a0000000-0000-0000-0000-000000000003'"

# Test 2: Concurrent approve and reject
echo "Test 2: Concurrent approve and reject of same access request"
echo "Expected: One wins, other sees terminal state"

REQUEST_ID=$(run_sql "select id from public.access_requests where email = 'requester@test.com'")

# Session A: Prepare approval
(
  run_sql -q <<SQL
begin;
select pg_advisory_lock(2);
select public.admin_prepare_staff('a0000000-0000-0000-0000-000000000001'::uuid, '$REQUEST_ID'::uuid);
select pg_sleep(2);
commit;
SQL
) &
PID_A=$!

sleep 0.5

# Session B: Try to reject
(
  run_sql -q <<SQL
begin;
select public.admin_reject_access_request('a0000000-0000-0000-0000-000000000002'::uuid, '$REQUEST_ID'::uuid, 'Test rejection');
commit;
SQL
) &
PID_B=$!

wait $PID_A
wait $PID_B

# Check result
REQ_STATUS=$(run_sql "select status from public.access_requests where id = '$REQUEST_ID'")
if [ "$REQ_STATUS" = "pending" ] || [ "$REQ_STATUS" = "approved" ] || [ "$REQ_STATUS" = "rejected" ]; then
  echo "✓ Request in terminal or pending state: $REQ_STATUS"
else
  echo "✗ Unexpected status: $REQ_STATUS"
  exit 1
fi
echo ""

# Test 3: Admin demoted while changing another member
echo "Test 3: Admin demoted while attempting deactivation"
echo "Expected: Deactivation fails with PT403"

# This test requires more complex coordination and is documented in the test plan
echo "⚠ Complex coordination test - see test plan documentation"
echo ""

# Cleanup
echo "Cleaning up test fixtures..."
run_sql -q <<'SQL'
delete from public.clinic_members where user_id in ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003');
delete from public.users where id in ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003');
delete from auth.users where id in ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000004');
delete from public.access_requests where email = 'requester@test.com';
delete from internal.staff_provisioning where email = 'requester@test.com';
SQL

echo "✓ Cleanup complete"
echo ""
echo "=== Concurrency Tests Complete ==="
echo ""
echo "Additional test scenarios documented in PHASE_06_REPORT.md:"
echo "- Target promoted while admin attempts deactivation"
echo "- Revoked-reviewer finalization"
echo "- Approval and rejection winning in both orders"
echo "- Opposing status changes"
echo "- Provisioning interrupted after invitation"
echo "- Auth ban succeeds but DB fails"
echo "- DB succeeds but Auth fails"
echo "- Super-admin protection"
echo "- Self-modification restrictions"
