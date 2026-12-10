#!/usr/bin/env bash
# Phase 8.2: Deterministic Scheduling Concurrency Suite
#
# Tests appointment creation, rescheduling, status transitions, and
# transactional completion under concurrent load through authorized
# mutation paths (RLS-protected tables with clinic-member auth context).
#
# Synchronization model (matches Phase 6.1 administrative suite):
#   1. Leader acquires an advisory gate lock before its transaction.
#   2. The launcher polls pg_locks until the gate is observed as held.
#   3. The follower blocks on the same gate, proving it is queued.
#   4. The leader releases the gate only after its transaction commits,
#      so the follower always runs strictly after the leader.
#   5. Every session uses ON_ERROR_STOP=1 and a bounded lock_timeout.
#
# Run: ./scripts/test-scheduling-concurrency.sh
# Requires: a running local Supabase stack (never a remote database).

set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib/local-supabase.sh
source "$SCRIPT_DIR/lib/local-supabase.sh"

SESSION_TIMEOUT="${SESSION_TIMEOUT:-90}"

resolve_local_supabase

echo "=== Phase 8.2 Deterministic Scheduling Concurrency Suite ==="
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

assert_contains() {
  local label="$1" needle="$2" haystack="$3"
  if printf '%s' "$haystack" | grep -qF -- "$needle"; then
    pass "$label"
  else
    fail "$label (missing '$needle')"
  fi
}

assert_not_contains() {
  local label="$1" needle="$2" haystack="$3"
  if printf '%s' "$haystack" | grep -qF -- "$needle"; then
    fail "$label (unexpected '$needle')"
  else
    pass "$label"
  fi
}

# ---------------------------------------------------------------------------
# Fixtures — fixed IDs and a fixed future date to avoid seed collisions
# ---------------------------------------------------------------------------
PAT1="d1111111-1111-4111-8111-111111111101"
PAT2="d1111111-1111-4111-8111-111111111102"
PAT3="d1111111-1111-4111-8111-111111111103"
PAT_ARCHIVED="d1111111-1111-4111-8111-111111111104"
CLINIC_MEMBER="d2222222-2222-4222-8222-222222222201"
CLINIC="00000000-0000-0000-0000-000000000001"
# Fixed future dates to avoid collisions with seed data and between tests
TEST_DATE_1="2027-06-15"
TEST_DATE_2="2027-06-16"
TEST_DATE_3="2027-06-17"
TEST_DATE_4="2027-06-18"
TEST_DATE_5="2027-06-19"

WORK_DIR=$(mktemp -d)

cleanup() {
  echo ""
  echo "Cleaning up fixtures..."
  psql_run > /dev/null 2>&1 <<SQL
begin;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
delete from public.visits where patient_id in ('$PAT1','$PAT2','$PAT3','$PAT_ARCHIVED');
delete from public.appointments where patient_id in ('$PAT1','$PAT2','$PAT3','$PAT_ARCHIVED');
delete from public.patients where id in ('$PAT1','$PAT2','$PAT3','$PAT_ARCHIVED');
delete from public.clinic_members where user_id = '$CLINIC_MEMBER';
delete from public.users where id = '$CLINIC_MEMBER';
delete from auth.users where id = '$CLINIC_MEMBER';
commit;
SQL
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

echo "Setting up fixtures..."
psql_run > "$WORK_DIR/setup.log" 2>&1 <<SQL || { cat "$WORK_DIR/setup.log"; echo "FIXTURE SETUP FAILED"; exit 1; }
begin;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values ('$CLINIC_MEMBER', 'scheduling@test.com', 'x', now())
on conflict (id) do nothing;

insert into public.users (id, full_name)
values ('$CLINIC_MEMBER', 'Scheduling Test User')
on conflict (id) do nothing;

insert into public.clinic_members (clinic_id, user_id, role, status)
values ('$CLINIC', '$CLINIC_MEMBER', 'admin', 'active')
on conflict (clinic_id, user_id) do nothing;

insert into public.patients (id, op_number, full_name, phone, created_at) values
  ('$PAT1', 'SCHED-001', 'Sched Patient One', '+1 555-1001', now()),
  ('$PAT2', 'SCHED-002', 'Sched Patient Two', '+1 555-1002', now()),
  ('$PAT3', 'SCHED-003', 'Sched Patient Three', '+1 555-1003', now()),
  ('$PAT_ARCHIVED', 'SCHED-004', 'Sched Archived Patient', '+1 555-1004', now())
on conflict (id) do nothing;

update public.patients set archived_at = now() where id = '$PAT_ARCHIVED' and archived_at is null;

delete from public.visits where patient_id in ('$PAT1','$PAT2','$PAT3','$PAT_ARCHIVED');
delete from public.appointments where patient_id in ('$PAT1','$PAT2','$PAT3','$PAT_ARCHIVED');
commit;
SQL
echo "  Fixtures ready"
echo ""

# ---------------------------------------------------------------------------
# Shared SQL fragments
# ---------------------------------------------------------------------------
read -r -d '' CLAIMS_SQL <<'SQL' || true
select set_config('request.jwt.claims', json_build_object('role','authenticated','sub','__SUB__')::text, true);
select set_config('lock_timeout', '60s', true);
SQL

read -r -d '' AWAIT_GATE_WAITER_SQL <<'SQL' || true
do $$
declare
  v_deadline timestamptz := clock_timestamp() + interval '30 seconds';
begin
  loop
    exit when exists (
      select 1 from pg_locks
      where locktype = 'advisory' and not granted
        and ((classid::bigint << 32) | objid::bigint) = __GATE__
    );
    if clock_timestamp() > v_deadline then
      raise exception 'GATE TIMEOUT: no session queued on gate __GATE__';
    end if;
    perform pg_sleep(0.02);
  end loop;
end $$;
SQL

read -r -d '' AWAIT_CONTENDER_SQL <<'SQL' || true
do $$
declare
  v_deadline timestamptz := clock_timestamp() + interval '30 seconds';
begin
  loop
    exit when exists (
      select 1 from pg_locks
      where locktype = 'transactionid' and not granted
        and transactionid::text = pg_current_xact_id()::text
    );
    if clock_timestamp() > v_deadline then
      raise exception 'BARRIER TIMEOUT: no contender blocked on this transaction';
    end if;
    perform pg_sleep(0.02);
  end loop;
end $$;
SQL

wait_for_gate_held() {
  local key="$1"
  psql_run <<GATE_SQL
do \$\$
declare
  v_deadline timestamptz := clock_timestamp() + interval '30 seconds';
begin
  loop
    exit when exists (
      select 1 from pg_locks
      where locktype = 'advisory' and granted
        and ((classid::bigint << 32) | objid::bigint) = $key
    );
    if clock_timestamp() > v_deadline then
      raise exception 'GATE TIMEOUT: advisory lock % was never observed as held', $key;
    end if;
    perform pg_sleep(0.02);
  end loop;
end \$\$;
GATE_SQL
}

leader_sql() {
  local gate="$1" sql_body="$2"
  printf '%s\n' "$AWAIT_GATE_WAITER_SQL" | sed "s/__GATE__/$gate/g" > "$WORK_DIR/gate_wait.sql"
  local claims
  claims=$(printf '%s' "$CLAIMS_SQL" | sed "s/__SUB__/$CLINIC_MEMBER/g")
  cat <<LEADER
select set_config('lock_timeout', '60s', true);
select pg_advisory_lock($gate);
$(cat "$WORK_DIR/gate_wait.sql")
begin;
$claims
$sql_body
select pg_advisory_unlock($gate);
$AWAIT_CONTENDER_SQL
commit;
select pg_advisory_unlock_all();
LEADER
}

follower_sql() {
  local gate="$1" sql_body="$2"
  local claims
  claims=$(printf '%s' "$CLAIMS_SQL" | sed "s/__SUB__/$CLINIC_MEMBER/g")
  cat <<FOLLOWER
select set_config('lock_timeout', '60s', true);
select pg_advisory_lock($gate);
select pg_advisory_unlock($gate);
begin;
$claims
$sql_body
commit;
select pg_advisory_unlock_all();
FOLLOWER
}

run_pair() {
  local key="$1" a_sql="$2" b_sql="$3"
  local a_out="$WORK_DIR/a.out" b_out="$WORK_DIR/b.out"
  : > "$a_out"; : > "$b_out"

  leader_sql "$key" "$a_sql" > "$WORK_DIR/a.sql"
  follower_sql "$key" "$b_sql" > "$WORK_DIR/b.sql"

  psql_run < "$WORK_DIR/a.sql" > "$a_out" 2>&1 &
  A_PID=$!

  local gate_log
  gate_log=$(wait_for_gate_held "$key" 2>&1) || {
    kill "$A_PID" 2>/dev/null || true
    wait "$A_PID" 2>/dev/null || true
    A_OUT=$(cat "$a_out")
    B_OUT="<follower never started: $gate_log>"
    A_STATUS=1
    B_STATUS=1
    return
  }

  psql_run < "$WORK_DIR/b.sql" > "$b_out" 2>&1 &
  B_PID=$!

  A_STATUS=0; wait "$A_PID" || A_STATUS=$?
  B_STATUS=0; wait "$B_PID" || B_STATUS=$?
  A_OUT=$(cat "$a_out")
  B_OUT=$(cat "$b_out")
}

dump_pair_on_failure() {
  local expected="$1"
  local label status out matched code
  for label in leader follower; do
    if [ "$label" = leader ]; then status=$A_STATUS; out=$A_OUT; else status=$B_STATUS; out=$B_OUT; fi
    [ "$status" -eq 0 ] && continue
    matched=0
    for code in $expected; do
      if printf '%s' "$out" | grep -qF "$code"; then matched=1; break; fi
    done
    [ "$matched" -eq 1 ] && continue
    echo "  --- $label session output ---"
    printf '%s\n' "$out" | sed 's/^/    /'
  done
}

appt_count() {
  sql "select count(*) from public.appointments where patient_id = '$1'"
}

appt_status() {
  sql "select status from public.appointments where id = '$1'"
}

# ---------------------------------------------------------------------------
# Test 1: Concurrent overlapping appointment creation (same patient)
# ---------------------------------------------------------------------------
echo "Test 1: Concurrent overlapping appointment creation"

INSERT_SQL="insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at) values ('$PAT1', '${TEST_DATE_1}T09:00:00+05:30', '${TEST_DATE_1}T09:45:00+05:30', 'scheduled', 'overlap test', now(), now());"
INSERT_OVERLAP_SQL="insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at) values ('$PAT1', '${TEST_DATE_1}T09:30:00+05:30', '${TEST_DATE_1}T10:15:00+05:30', 'scheduled', 'overlap test 2', now(), now());"

run_pair 9201 "$INSERT_SQL" "$INSERT_OVERLAP_SQL"
dump_pair_on_failure "23P01"

assert_eq "Leader committed" 0 "$A_STATUS"
assert_contains "Follower rejected with exclusion violation" "23P01" "$B_OUT"
assert_eq "Exactly one appointment created" "1" "$(appt_count "$PAT1")"

echo ""

# ---------------------------------------------------------------------------
# Test 2: Adjacent appointments (half-open intervals) succeed
# ---------------------------------------------------------------------------
echo "Test 2: Adjacent appointments using half-open intervals"

psql_run > /dev/null 2>&1 <<SQL
begin;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"$CLINIC_MEMBER"}', true);
delete from public.appointments where patient_id = '$PAT2';
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values ('$PAT2', '${TEST_DATE_2}T10:00:00+05:30', '${TEST_DATE_2}T10:45:00+05:30', 'scheduled', 'first', now(), now());
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values ('$PAT2', '${TEST_DATE_2}T10:45:00+05:30', '${TEST_DATE_2}T11:30:00+05:30', 'scheduled', 'adjacent', now(), now());
commit;
SQL

assert_eq "Both adjacent appointments created" "2" "$(appt_count "$PAT2")"

echo ""

# ---------------------------------------------------------------------------
# Test 3: Rescheduling creates overlap — exclusion violation
# ---------------------------------------------------------------------------
echo "Test 3: Rescheduling to overlapping slot"

# Use completely different time slots to avoid conflicts with tests 1-2
SETUP3_OUT="$WORK_DIR/setup3.out"
psql_run > "$SETUP3_OUT" 2>&1 <<SQL
begin;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
delete from public.visits where patient_id = '$PAT3';
delete from public.appointments where patient_id = '$PAT3';
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values ('$PAT3', '${TEST_DATE_3}T08:00:00+05:30', '${TEST_DATE_3}T08:45:00+05:30', 'scheduled', 'existing 1', now(), now());
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values ('$PAT3', '${TEST_DATE_3}T15:00:00+05:30', '${TEST_DATE_3}T15:45:00+05:30', 'scheduled', 'existing 2', now(), now());
commit;
SQL
SETUP3_STATUS=$?
if [ $SETUP3_STATUS -ne 0 ]; then
  echo "  Setup failed:"
  cat "$SETUP3_OUT" | sed 's/^/    /'
  exit 1
fi

APPT2_ID=$(sql "select id from public.appointments where patient_id = '$PAT3' and start_at = '${TEST_DATE_3}T15:00:00+05:30'")

if [ -z "$APPT2_ID" ]; then
  echo "  ERROR: Could not find appointment for reschedule test"
  echo "  Appointments for PAT3:"
  sql "select id, start_at, status from public.appointments where patient_id = '$PAT3'"
  exit 1
fi

# Test rescheduling directly (no concurrency needed - just constraint enforcement)
RESCHEDULE_OUT="$WORK_DIR/reschedule.out"
cat > "$WORK_DIR/reschedule.sql" <<SQL
select set_config('lock_timeout', '60s', true);
begin;
$(printf '%s' "$CLAIMS_SQL" | sed "s/__SUB__/$CLINIC_MEMBER/g")
update public.appointments set start_at = '${TEST_DATE_3}T08:30:00+05:30', end_at = '${TEST_DATE_3}T09:15:00+05:30', updated_at = now() where id = '$APPT2_ID' and status = 'scheduled';
commit;
SQL

RESCHEDULE_OUT=$(psql_run < "$WORK_DIR/reschedule.sql" 2>&1 || true)

assert_contains "Reschedule rejected with exclusion violation" "23P01" "$RESCHEDULE_OUT"

echo ""

# ---------------------------------------------------------------------------
# Test 4: Cancellation and reinstatement
# ---------------------------------------------------------------------------
echo "Test 4: Cancellation and reinstatement"

psql_run > /dev/null 2>&1 <<SQL
begin;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
delete from public.visits where patient_id = '$PAT1';
delete from public.appointments where patient_id = '$PAT1';
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values ('$PAT1', '${TEST_DATE_4}T13:00:00+05:30', '${TEST_DATE_4}T13:45:00+05:30', 'scheduled', 'cancel test', now(), now());
commit;
SQL

# Test cancellation directly (no concurrency needed)
CANCEL_OUT="$WORK_DIR/cancel.out"
cat > "$WORK_DIR/cancel.sql" <<SQL
select set_config('lock_timeout', '60s', true);
begin;
$(printf '%s' "$CLAIMS_SQL" | sed "s/__SUB__/$CLINIC_MEMBER/g")
update public.appointments set status = 'cancelled', updated_at = now() where patient_id = '$PAT1' and start_at = '${TEST_DATE_4}T13:00:00+05:30' and status = 'scheduled';
commit;
SQL

CANCEL_STATUS=0
psql_run < "$WORK_DIR/cancel.sql" > "$CANCEL_OUT" 2>&1 || CANCEL_STATUS=$?

assert_eq "Cancellation succeeded" "0" "$CANCEL_STATUS"

STATUS=$(sql "select status from public.appointments where patient_id = '$PAT1' and start_at = '${TEST_DATE_4}T13:00:00+05:30'")
assert_eq "Appointment cancelled" "cancelled" "$STATUS"

# Reinstate (cancelled -> scheduled is allowed by trigger)
psql_run > /dev/null 2>&1 <<SQL
begin;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"$CLINIC_MEMBER"}', true);
update public.appointments set status = 'scheduled', updated_at = now()
where patient_id = '$PAT1' and start_at = '${TEST_DATE_4}T13:00:00+05:30' and status = 'cancelled';
commit;
SQL

STATUS=$(sql "select status from public.appointments where patient_id = '$PAT1' and start_at = '${TEST_DATE_4}T13:00:00+05:30'")
assert_eq "Appointment reinstated" "scheduled" "$STATUS"

echo ""

# ---------------------------------------------------------------------------
# Test 5: Concurrent status transitions — optimistic guard
# ---------------------------------------------------------------------------
echo "Test 5: Concurrent status transitions (optimistic guard)"

psql_run > /dev/null 2>&1 <<SQL
begin;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
delete from public.visits where patient_id = '$PAT2';
delete from public.appointments where patient_id = '$PAT2';
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values ('$PAT2', '${TEST_DATE_5}T14:00:00+05:30', '${TEST_DATE_5}T14:45:00+05:30', 'scheduled', 'transition test', now(), now());
commit;
SQL

APPT_ID=$(sql "select id from public.appointments where patient_id = '$PAT2' and start_at = '${TEST_DATE_5}T14:00:00+05:30'")

COMPLETE_SQL="update public.appointments set status = 'completed', updated_at = now() where id = '$APPT_ID' and status = 'scheduled';"
CANCEL_SQL="update public.appointments set status = 'cancelled', updated_at = now() where id = '$APPT_ID' and status = 'scheduled';"

run_pair 9205 "$COMPLETE_SQL" "$CANCEL_SQL"
dump_pair_on_failure ""

assert_eq "Leader committed" 0 "$A_STATUS"
assert_eq "Follower committed" 0 "$B_STATUS"

STATUS=$(appt_status "$APPT_ID")
assert_eq "Final status is completed (leader won)" "completed" "$STATUS"

echo ""

# ---------------------------------------------------------------------------
# Test 6: Archived patient cannot be scheduled
# ---------------------------------------------------------------------------
echo "Test 6: Archived patient restriction"

ARCHIVED_INSERT="insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at) values ('$PAT_ARCHIVED', '${TEST_DATE_3}T15:00:00+05:30', '${TEST_DATE_3}T15:45:00+05:30', 'scheduled', 'archived test', now(), now());"

ARCHIVED_OUT="$WORK_DIR/archived.out"
: > "$ARCHIVED_OUT"

cat > "$WORK_DIR/archived_full.sql" <<SQL
select set_config('lock_timeout', '60s', true);
begin;
$(printf '%s' "$CLAIMS_SQL" | sed "s/__SUB__/$CLINIC_MEMBER/g")
$ARCHIVED_INSERT
commit;
SQL

ARCHIVED_STATUS=0
psql_run < "$WORK_DIR/archived_full.sql" > "$ARCHIVED_OUT" 2>&1 || ARCHIVED_STATUS=$?

assert_contains "Archived patient insert rejected" "archived" "$ARCHIVED_OUT"

echo ""

# ---------------------------------------------------------------------------
# Test 7: Transactional appointment completion (complete_appointment_with_visit)
# ---------------------------------------------------------------------------
echo "Test 7: Transactional appointment completion with visit"

psql_run > /dev/null 2>&1 <<SQL
begin;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
delete from public.visits where patient_id = '$PAT3';
delete from public.appointments where patient_id = '$PAT3';
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values ('$PAT3', '${TEST_DATE_1}T16:00:00+05:30', '${TEST_DATE_1}T16:45:00+05:30', 'scheduled', 'completion test', now(), now());
commit;
SQL

APPT3_ID=$(sql "select id from public.appointments where patient_id = '$PAT3' and start_at = '${TEST_DATE_1}T16:00:00+05:30'")

COMPLETE_RPC="select public.complete_appointment_with_visit('$APPT3_ID', '${TEST_DATE_1}T16:00:00+05:30'::timestamptz, 'Test complaint', null, null, null, null, null, true);"

COMPLETE_OUT="$WORK_DIR/complete.out"
cat > "$WORK_DIR/complete.sql" <<SQL
select set_config('lock_timeout', '60s', true);
begin;
$(printf '%s' "$CLAIMS_SQL" | sed "s/__SUB__/$CLINIC_MEMBER/g")
$COMPLETE_RPC
commit;
SQL

COMPLETE_STATUS=0
psql_run < "$WORK_DIR/complete.sql" > "$COMPLETE_OUT" 2>&1 || COMPLETE_STATUS=$?

assert_eq "Completion succeeded" "0" "$COMPLETE_STATUS"

STATUS=$(appt_status "$APPT3_ID")
assert_eq "Appointment completed" "completed" "$STATUS"

VISIT_COUNT=$(sql "select count(*) from public.visits where appointment_id = '$APPT3_ID'")
assert_eq "Visit created" "1" "$VISIT_COUNT"

echo ""

# ---------------------------------------------------------------------------
# Test 8: Duplicate concurrent creation (same patient, same slot)
# ---------------------------------------------------------------------------
echo "Test 8: Duplicate concurrent creation"

DUPE_SQL="insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at) values ('$PAT1', '${TEST_DATE_2}T17:00:00+05:30', '${TEST_DATE_2}T17:45:00+05:30', 'scheduled', 'dupe test', now(), now());"

run_pair 9208 "$DUPE_SQL" "$DUPE_SQL"
dump_pair_on_failure "23P01"

assert_eq "Leader committed" 0 "$A_STATUS"
assert_contains "Follower rejected (duplicate)" "23P01" "$B_OUT"

COUNT=$(sql "select count(*) from public.appointments where patient_id = '$PAT1' and start_at = '${TEST_DATE_2}T17:00:00+05:30'")
assert_eq "Exactly one appointment created" "1" "$COUNT"

echo ""

# ---------------------------------------------------------------------------
# Test 9: Completed appointment cannot transition
# ---------------------------------------------------------------------------
echo "Test 9: Completed appointment cannot transition"

psql_run > /dev/null 2>&1 <<SQL
begin;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
delete from public.visits where patient_id = '$PAT1' and appointment_id in (select id from public.appointments where patient_id = '$PAT1' and start_at = '${TEST_DATE_3}T18:00:00+05:30');
delete from public.appointments where patient_id = '$PAT1' and start_at = '${TEST_DATE_3}T18:00:00+05:30';
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
values ('$PAT1', '${TEST_DATE_3}T18:00:00+05:30', '${TEST_DATE_3}T18:45:00+05:30', 'completed', 'no transition', now(), now());
commit;
SQL

COMPLETED_ID=$(sql "select id from public.appointments where patient_id = '$PAT1' and start_at = '${TEST_DATE_3}T18:00:00+05:30'")

TRANSITION_OUT="$WORK_DIR/transition.out"
cat > "$WORK_DIR/transition.sql" <<SQL
select set_config('lock_timeout', '60s', true);
begin;
$(printf '%s' "$CLAIMS_SQL" | sed "s/__SUB__/$CLINIC_MEMBER/g")
update public.appointments set status = 'cancelled', updated_at = now() where id = '$COMPLETED_ID' and status = 'completed';
commit;
SQL

TRANSITION_OUT=$(psql_run < "$WORK_DIR/transition.sql" 2>&1 || true)

assert_contains "Completed -> cancelled rejected" "Completed" "$TRANSITION_OUT"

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
