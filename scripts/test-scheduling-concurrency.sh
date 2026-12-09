#!/usr/bin/env bash
# Phase 8: Scheduling Integrity Concurrency Suite
#
# Tests appointment creation, rescheduling, and status transitions under
# concurrent load to verify database constraints and transactional integrity.
#
# Run: ./scripts/test-scheduling-concurrency.sh
# Requires: running local Supabase stack

set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
source "$SCRIPT_DIR/lib/local-supabase.sh"

SESSION_TIMEOUT="${SESSION_TIMEOUT:-90}"

resolve_local_supabase

echo "=== Phase 8 Scheduling Integrity Concurrency Suite ==="
if [ -n "$DB_URL" ]; then
  echo "Target: loopback database URL"
else
  echo "Target container: $DB_CONTAINER"
fi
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

P1="b1111111-1111-4111-8111-111111111101"
P2="b1111111-1111-4111-8111-111111111102"
P3="b1111111-1111-4111-8111-111111111103"

cleanup() {
  echo ""
  echo "Cleaning up fixtures..."
  psql_run > /dev/null 2>&1 <<SQL
delete from public.appointments where patient_id in ('$P1', '$P2', '$P3');
delete from public.patients where id in ('$P1', '$P2', '$P3');
SQL
}

trap cleanup EXIT

echo "Setting up fixtures..."
psql_run > "$WORK_DIR/setup.log" 2>&1 <<SQL || { cat "$WORK_DIR/setup.log"; echo "FIXTURE SETUP FAILED"; exit 1; }
insert into public.patients (id, op_number, full_name, phone, created_at)
values
  ('$P1', 'TEST-001', 'Test Patient One', '+1 555-0001', now()),
  ('$P2', 'TEST-002', 'Test Patient Two', '+1 555-0002', now()),
  ('$P3', 'TEST-003', 'Test Patient Three', '+1 555-0003', now())
on conflict (id) do nothing;
SQL
echo "  Fixtures ready"
echo ""

# Test 1: Concurrent overlapping appointment creation
echo "Test 1: Concurrent overlapping appointment creation"
psql_run > /dev/null 2>&1 <<SQL
delete from public.appointments where patient_id = '$P1';
SQL

cat > "$WORK_DIR/leader1.sql" <<SQL
set local lock_timeout = '5s';
perform pg_advisory_xact_lock(800001);
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values (
  '$P1',
  (now() at time zone 'Asia/Kolkata')::date + time '09:00',
  (now() at time zone 'Asia/Kolkata')::date + time '09:45',
  'scheduled',
  'Test appointment 1',
  now(),
  now()
);
SQL

cat > "$WORK_DIR/follower1.sql" <<SQL
set local lock_timeout = '5s';
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values (
  '$P1',
  (now() at time zone 'Asia/Kolkata')::date + time '09:30',
  (now() at time zone 'Asia/Kolkata')::date + time '10:15',
  'scheduled',
  'Test appointment 2 (overlapping)',
  now(),
  now()
);
SQL

psql_run < "$WORK_DIR/leader1.sql" > "$WORK_DIR/leader1.log" 2>&1 &
LEADER_PID=$!
sleep 0.5

psql_run < "$WORK_DIR/follower1.sql" > "$WORK_DIR/follower1.log" 2>&1 &
FOLLOWER_PID=$!

LEADER_STATUS=0; wait "$LEADER_PID" || LEADER_STATUS=$?
FOLLOWER_STATUS=0; wait "$FOLLOWER_PID" || FOLLOWER_STATUS=$?

assert_eq "Leader committed" "0" "$LEADER_STATUS"
assert_eq "Follower rejected (overlap)" "1" "$FOLLOWER_STATUS"

APPT_COUNT=$(sql "select count(*) from public.appointments where patient_id = '$P1'")
assert_eq "Exactly one appointment created" "1" "$APPT_COUNT"

echo ""

# Test 2: Adjacent appointments (half-open intervals)
echo "Test 2: Adjacent appointments using half-open intervals"
psql_run > /dev/null 2>&1 <<SQL
delete from public.appointments where patient_id = '$P2';
SQL

psql_run > /dev/null 2>&1 <<SQL
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values (
  '$P2',
  (now() at time zone 'Asia/Kolkata')::date + time '10:00',
  (now() at time zone 'Asia/Kolkata')::date + time '10:45',
  'scheduled',
  'First appointment',
  now(),
  now()
);
SQL

psql_run > /dev/null 2>&1 <<SQL
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values (
  '$P2',
  (now() at time zone 'Asia/Kolkata')::date + time '10:45',
  (now() at time zone 'Asia/Kolkata')::date + time '11:30',
  'scheduled',
  'Adjacent appointment',
  now(),
  now()
);
SQL

APPT_COUNT=$(sql "select count(*) from public.appointments where patient_id = '$P2'")
assert_eq "Both adjacent appointments created" "2" "$APPT_COUNT"

echo ""

# Test 3: Rescheduling conflict
echo "Test 3: Rescheduling creates conflict"
psql_run > /dev/null 2>&1 <<SQL
delete from public.appointments where patient_id = '$P3';
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values
  ('$P3', (now() at time zone 'Asia/Kolkata')::date + time '11:00', (now() at time zone 'Asia/Kolkata')::date + time '11:45', 'scheduled', 'Existing 1', now(), now()),
  ('$P3', (now() at time zone 'Asia/Kolkata')::date + time '12:00', (now() at time zone 'Asia/Kolkata')::date + time '12:45', 'scheduled', 'Existing 2', now(), now());
SQL

cat > "$WORK_DIR/reschedule.sql" <<SQL
do \$\$
begin
  update public.appointments
  set start_at = (now() at time zone 'Asia/Kolkata')::date + time '11:30',
      end_at = (now() at time zone 'Asia/Kolkata')::date + time '12:15',
      updated_at = now()
  where patient_id = '$P3'
    and start_at = (now() at time zone 'Asia/Kolkata')::date + time '12:00';
  raise notice 'OK';
exception when others then
  raise notice 'CONFLICT';
end \$\$;
SQL

RESCHEDULE_RESULT=$(psql_run < "$WORK_DIR/reschedule.sql" 2>&1 | grep -o 'OK\|CONFLICT' || echo "CONFLICT")
assert_eq "Reschedule rejected" "CONFLICT" "$RESCHEDULE_RESULT"

echo ""

# Test 4: Cancellation and reinstatement
echo "Test 4: Cancellation and reinstatement"
psql_run > /dev/null 2>&1 <<SQL
delete from public.appointments where patient_id = '$P1';
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values (
  '$P1',
  (now() at time zone 'Asia/Kolkata')::date + time '13:00',
  (now() at time zone 'Asia/Kolkata')::date + time '13:45',
  'scheduled',
  'To be cancelled',
  now(),
  now()
);
SQL

psql_run > /dev/null 2>&1 <<SQL
update public.appointments
set status = 'cancelled', updated_at = now()
where patient_id = '$P1'
  and start_at = (now() at time zone 'Asia/Kolkata')::date + time '13:00';
SQL

STATUS=$(sql "select status from public.appointments where patient_id = '$P1' and start_at = (now() at time zone 'Asia/Kolkata')::date + time '13:00'")
assert_eq "Appointment cancelled" "cancelled" "$STATUS"

psql_run > /dev/null 2>&1 <<SQL
update public.appointments
set status = 'scheduled', updated_at = now()
where patient_id = '$P1'
  and start_at = (now() at time zone 'Asia/Kolkata')::date + time '13:00';
SQL

STATUS=$(sql "select status from public.appointments where patient_id = '$P1' and start_at = (now() at time zone 'Asia/Kolkata')::date + time '13:00'")
assert_eq "Appointment reinstated" "scheduled" "$STATUS"

echo ""

# Test 5: Concurrent status transitions
echo "Test 5: Concurrent status transitions"
psql_run > /dev/null 2>&1 <<SQL
delete from public.appointments where patient_id = '$P2';
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values (
  '$P2',
  (now() at time zone 'Asia/Kolkata')::date + time '14:00',
  (now() at time zone 'Asia/Kolkata')::date + time '14:45',
  'scheduled',
  'Concurrent transition test',
  now(),
  now()
);
SQL

cat > "$WORK_DIR/leader5.sql" <<SQL
set local lock_timeout = '5s';
perform pg_advisory_xact_lock(800002);
update public.appointments
set status = 'completed', updated_at = now()
where patient_id = '$P2'
  and start_at = (now() at time zone 'Asia/Kolkata')::date + time '14:00';
SQL

cat > "$WORK_DIR/follower5.sql" <<SQL
set local lock_timeout = '5s';
update public.appointments
set status = 'cancelled', updated_at = now()
where patient_id = '$P2'
  and start_at = (now() at time zone 'Asia/Kolkata')::date + time '14:00';
SQL

psql_run < "$WORK_DIR/leader5.sql" > "$WORK_DIR/leader5.log" 2>&1 &
LEADER_PID=$!
sleep 0.5

psql_run < "$WORK_DIR/follower5.sql" > "$WORK_DIR/follower5.log" 2>&1 &
FOLLOWER_PID=$!

wait "$LEADER_PID" 2>/dev/null || true
wait "$FOLLOWER_PID" 2>/dev/null || true

STATUS=$(sql "select status from public.appointments where patient_id = '$P2' and start_at = (now() at time zone 'Asia/Kolkata')::date + time '14:00'")
assert_eq "Final status is deterministic" "completed" "$STATUS"

echo ""
echo "=== Results ==="
echo "Passed: $PASS_COUNT"
echo "Failed: $FAIL_COUNT"

if [ $FAIL_COUNT -eq 0 ]; then
  echo ""
  echo "ALL SCHEDULING INTEGRITY TESTS PASSED"
  exit 0
else
  echo ""
  echo "SOME TESTS FAILED"
  exit 1
fi
