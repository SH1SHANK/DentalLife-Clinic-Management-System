#!/usr/bin/env bash
# Phase 6.1: Deterministic Administrative Concurrency Suite
#
# Synchronization model (no blind timing sleeps):
#   1. The leader session takes a session-level advisory lock (the "gate") as
#      its first statement and holds it until its administrative RPC has
#      acquired the clinic row lock.
#   2. The launcher polls pg_locks until the gate is observed as held and only
#      then starts the follower, so the follower can never win the gate.
#   3. The leader polls pg_locks until it observes an ungranted advisory lock
#      request on the gate, i.e. the follower is provably queued.
#   4. The leader opens the gate and then polls pg_locks until it observes a
#      backend blocked on its own transaction id, i.e. the follower is queued
#      behind the clinic row lock. Only then does the leader commit.
#   5. Every session runs with ON_ERROR_STOP=1 and a bounded lock_timeout, and
#      every psql process is wrapped in `timeout`, so a lost handshake fails
#      loudly instead of hanging.
#
# Run: ./scripts/test-administrative-concurrency.sh
# Requires: a running local Supabase stack (never a remote/production database).

set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib/local-supabase.sh
source "$SCRIPT_DIR/lib/local-supabase.sh"

SESSION_TIMEOUT="${SESSION_TIMEOUT:-90}"

resolve_local_supabase

echo "=== Phase 6.1 Deterministic Administrative Concurrency Suite ==="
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
    fail "$label (missing '$needle' in: $(printf '%s' "$haystack" | tr '\n' ' '))"
  fi
}

assert_not_contains() {
  local label="$1" needle="$2" haystack="$3"
  if printf '%s' "$haystack" | grep -qF -- "$needle"; then
    fail "$label (unexpected '$needle' in: $(printf '%s' "$haystack" | tr '\n' ' '))"
  else
    pass "$label"
  fi
}

# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------
CLINIC="00000000-0000-0000-0000-000000000001"
ADMIN1="c0000000-0000-0000-0000-000000000001"
ADMIN2="c0000000-0000-0000-0000-000000000002"
TARGET="c0000000-0000-0000-0000-000000000003"
SUPER="c0000000-0000-0000-0000-000000000004"
INVITEE="c0000000-0000-0000-0000-000000000005"
REJECTEE="c0000000-0000-0000-0000-000000000006"
SUPERSEDED="c0000000-0000-0000-0000-000000000007"
ALL_IDS="'$ADMIN1', '$ADMIN2', '$TARGET', '$SUPER', '$INVITEE', '$REJECTEE', '$SUPERSEDED'"

WORK_DIR=$(mktemp -d)
trap 'rm -rf "$WORK_DIR"' EXIT

echo "Setting up fixtures..."

# The super_admin invariants forbid deactivating or deleting an active
# super_admin membership. Demote it to admin under the transfer flag first.
psql_run > "$WORK_DIR/setup.log" 2>&1 <<SETUP_SQL || { cat "$WORK_DIR/setup.log"; echo "FIXTURE SETUP FAILED"; exit 1; }
begin;
select set_config('dentallife.allow_super_admin_transfer', 'on', true);

update public.clinic_members set role = 'admin'
  where role = 'super_admin' and user_id in ($ALL_IDS);

delete from internal.staff_provisioning where email like 'concurrency61_%@test.com';
delete from public.access_requests where email like 'concurrency61_%@test.com';
delete from public.clinic_members where user_id in ($ALL_IDS);
delete from public.users where id in ($ALL_IDS);
delete from auth.users where id in ($ALL_IDS);

insert into auth.users (id, email, encrypted_password, email_confirmed_at) values
  ('$ADMIN1', 'concurrency61_admin1@test.com', 'x', now()),
  ('$ADMIN2', 'concurrency61_admin2@test.com', 'x', now()),
  ('$TARGET', 'concurrency61_target@test.com', 'x', now()),
  ('$SUPER', 'concurrency61_super@test.com', 'x', now()),
  ('$INVITEE', 'concurrency61_approve@test.com', 'x', now()),
  ('$REJECTEE', 'concurrency61_reject@test.com', 'x', now()),
  ('$SUPERSEDED', 'concurrency61_superseded@test.com', 'x', now());

insert into public.users (id, full_name) values
  ('$ADMIN1', 'Concurrency Admin 1'),
  ('$ADMIN2', 'Concurrency Admin 2'),
  ('$TARGET', 'Concurrency Target'),
  ('$SUPER', 'Concurrency Super');

insert into public.clinic_members (clinic_id, user_id, role, status) values
  ('$CLINIC', '$ADMIN1', 'admin', 'active'),
  ('$CLINIC', '$ADMIN2', 'admin', 'active'),
  ('$CLINIC', '$TARGET', 'staff', 'active'),
  ('$CLINIC', '$SUPER', 'super_admin', 'active');

insert into public.access_requests (clinic_id, email, full_name, status) values
  ('$CLINIC', 'concurrency61_approve@test.com', 'Approve Candidate', 'pending'),
  ('$CLINIC', 'concurrency61_reject@test.com', 'Reject Candidate', 'pending');
commit;
SETUP_SQL

echo "  Fixtures ready"
echo ""

# ---------------------------------------------------------------------------
# Shared SQL fragments
# ---------------------------------------------------------------------------
read -r -d '' CLAIMS_SQL <<'SQL' || true
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('lock_timeout', '60s', true);
SQL

# Authenticated-contract SQL builders (Phase 10.2): each session sets its own
# JWT actor claims, then calls the authenticated RPC. The shared
# internal transaction (locks, authorization, audit) is unchanged.
auth_claims_sql() { printf "select set_config('request.jwt.claims', '{\"sub\":\"%s\",\"role\":\"authenticated\"}', true);" "$1"; }
change_staff_sql() { printf "%s select public.change_clinic_staff('%s', '%s');" "$(auth_claims_sql "$1")" "$2" "$3"; }
reject_request_sql() { printf "%s select public.reject_clinic_access_request('%s', '%s');" "$(auth_claims_sql "$1")" "$2" "$3"; }
retry_deletion_sql() { printf "%s select public.retry_failed_patient_file_deletion('%s');" "$(auth_claims_sql "$1")" "$2"; }

# Leader waits until a follower is provably queued on the advisory gate, which
# guarantees the leader enters its transaction first.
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
  local gate="$1" rpc="$2"
  printf '%s\n' "$AWAIT_GATE_WAITER_SQL" | sed "s/__GATE__/$gate/g" > "$WORK_DIR/gate_wait.sql"
  cat <<LEADER
select set_config('lock_timeout', '60s', true);
select pg_advisory_lock($gate);
$(cat "$WORK_DIR/gate_wait.sql")
begin;
$CLAIMS_SQL
$rpc
select pg_advisory_unlock($gate);
$AWAIT_CONTENDER_SQL
commit;
select pg_advisory_unlock_all();
LEADER
}

follower_sql() {
  local gate="$1" rpc="$2"
  cat <<FOLLOWER
select set_config('lock_timeout', '60s', true);
select pg_advisory_lock($gate);
select pg_advisory_unlock($gate);
begin;
$CLAIMS_SQL
$rpc
commit;
select pg_advisory_unlock_all();
FOLLOWER
}

# run_pair <gate-key> <leader-rpc-sql> <follower-rpc-sql>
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
  local label status out code matched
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

member_status() { sql "select status from public.clinic_members where user_id = '$1'"; }
member_role() { sql "select role from public.clinic_members where user_id = '$1'"; }
auth_banned() { sql "select banned_until is not null from auth.users where id = '$1'"; }
audit_count() {
  sql "select count(*) from internal.audit_logs
       where entity_id = '$1' and action = '$2' and occurred_at > '$3'::timestamptz"
}
request_id_by_name() {
  sql "select id from public.access_requests where full_name = '$1' order by requested_at limit 1"
}
claim_id_by_email() {
  sql "select id from internal.staff_provisioning where email = '$1'"
}

reset_target() {
  sql "update public.clinic_members set status = 'active', role = 'staff',
         deactivated_at = null, deactivated_by = null where user_id = '$TARGET'" > /dev/null
  sql "update auth.users set banned_until = null where id = '$TARGET'" > /dev/null
}

# ---------------------------------------------------------------------------
# Test 1: Concurrent identical deactivations serialize to one transition
# ---------------------------------------------------------------------------
echo "Test 1: Concurrent identical deactivations"
MARK=$(sql "select now()")
run_pair 9101 \
  "$(change_staff_sql $ADMIN1 $TARGET deactivate)" \
  "$(change_staff_sql $ADMIN2 $TARGET deactivate)"
dump_pair_on_failure ""

assert_eq "Leader committed" 0 "$A_STATUS"
assert_eq "Follower committed" 0 "$B_STATUS"
assert_not_contains "Leader observed the contender" "BARRIER TIMEOUT" "$A_OUT"
assert_eq "Target membership is deactivated" "deactivated" "$(member_status "$TARGET")"
assert_eq "Target Auth identity is banned" "t" "$(auth_banned "$TARGET")"
assert_eq "Exactly one deactivation audit entry" 1 "$(audit_count "$TARGET" staff_deactivated "$MARK")"
reset_target
echo ""

# ---------------------------------------------------------------------------
# Test 2: Opposing mutations — deactivate wins the lock, reactivate runs second
# ---------------------------------------------------------------------------
echo "Test 2: Opposing mutations (deactivate then reactivate)"
MARK=$(sql "select now()")
run_pair 9102 \
  "$(change_staff_sql $ADMIN1 $TARGET deactivate)" \
  "$(change_staff_sql $ADMIN2 $TARGET reactivate)"
dump_pair_on_failure ""

assert_eq "Both sessions committed" "0 0" "$A_STATUS $B_STATUS"
assert_not_contains "Leader observed the contender" "BARRIER TIMEOUT" "$A_OUT"
assert_eq "Final membership is active" "active" "$(member_status "$TARGET")"
assert_eq "Final Auth ban is cleared" "f" "$(auth_banned "$TARGET")"
assert_eq "One deactivation audit entry" 1 "$(audit_count "$TARGET" staff_deactivated "$MARK")"
assert_eq "One reactivation audit entry" 1 "$(audit_count "$TARGET" staff_reactivated "$MARK")"
echo ""

# ---------------------------------------------------------------------------
# Test 3: Opposing mutations in the reverse order
# ---------------------------------------------------------------------------
echo "Test 3: Opposing mutations (reactivate then deactivate)"
sql "update public.clinic_members set status = 'deactivated', deactivated_at = now(), deactivated_by = '$ADMIN1' where user_id = '$TARGET'" > /dev/null
sql "update auth.users set banned_until = now() + interval '876000 hours' where id = '$TARGET'" > /dev/null
MARK=$(sql "select now()")
run_pair 9103 \
  "$(change_staff_sql $ADMIN1 $TARGET reactivate)" \
  "$(change_staff_sql $ADMIN2 $TARGET deactivate)"
dump_pair_on_failure ""

assert_eq "Both sessions committed" "0 0" "$A_STATUS $B_STATUS"
assert_not_contains "Leader observed the contender" "BARRIER TIMEOUT" "$A_OUT"
assert_eq "Final membership is deactivated" "deactivated" "$(member_status "$TARGET")"
assert_eq "Final Auth identity is banned" "t" "$(auth_banned "$TARGET")"
assert_eq "One reactivation audit entry" 1 "$(audit_count "$TARGET" staff_reactivated "$MARK")"
assert_eq "One deactivation audit entry" 1 "$(audit_count "$TARGET" staff_deactivated "$MARK")"
reset_target
echo ""

# ---------------------------------------------------------------------------
# Test 4: Revoked reviewer — actor demoted while its request is in flight
# ---------------------------------------------------------------------------
echo "Test 4: Revoked reviewer (actor demoted mid-flight)"
MARK=$(sql "select now()")
run_pair 9104 \
  "$(change_staff_sql $SUPER $ADMIN2 demote_to_staff)" \
  "$(change_staff_sql $ADMIN2 $TARGET deactivate)"
dump_pair_on_failure "PT403"

assert_eq "Demotion session committed" 0 "$A_STATUS"
assert_not_contains "Demotion session observed the contender" "BARRIER TIMEOUT" "$A_OUT"
assert_eq "Reviewer was demoted" "staff" "$(member_role "$ADMIN2")"
assert_contains "Revoked reviewer is rejected" "PT403" "$B_OUT"
assert_eq "Target remains active" "active" "$(member_status "$TARGET")"
assert_eq "Target is not banned" "f" "$(auth_banned "$TARGET")"
assert_eq "No deactivation audit entry" 0 "$(audit_count "$TARGET" staff_deactivated "$MARK")"
sql "update public.clinic_members set role = 'admin' where user_id = '$ADMIN2'" > /dev/null
echo ""

# ---------------------------------------------------------------------------
# Test 5: Target promoted while a deactivation is in flight
# ---------------------------------------------------------------------------
echo "Test 5: Target promoted mid-flight"
MARK=$(sql "select now()")
run_pair 9105 \
  "$(change_staff_sql $SUPER $TARGET promote_to_admin)" \
  "$(change_staff_sql $ADMIN1 $TARGET deactivate)"
dump_pair_on_failure "PT403"

assert_eq "Promotion session committed" 0 "$A_STATUS"
assert_not_contains "Promotion session observed the contender" "BARRIER TIMEOUT" "$A_OUT"
assert_eq "Target was promoted" "admin" "$(member_role "$TARGET")"
assert_contains "Admin cannot deactivate another admin" "PT403" "$B_OUT"
assert_eq "Target remains active" "active" "$(member_status "$TARGET")"
assert_eq "Target is not banned" "f" "$(auth_banned "$TARGET")"
assert_eq "No deactivation audit entry" 0 "$(audit_count "$TARGET" staff_deactivated "$MARK")"
reset_target
echo ""

# ---------------------------------------------------------------------------
# Test 6: Concurrent approval vs rejection — approval wins
# ---------------------------------------------------------------------------
echo "Test 6: Concurrent approve/reject (approval wins)"
REQ_APPROVE=$(request_id_by_name "Approve Candidate")
MARK=$(sql "select now()")
run_pair 9106 \
  "select public.admin_finish_staff(
     '$ADMIN1',
     (public.admin_prepare_staff('$ADMIN1', '$REQ_APPROVE') ->> 'claim_id')::uuid,
     '$INVITEE'
   );" \
  "$(reject_request_sql $ADMIN2 $REQ_APPROVE 'concurrent rejection')"
dump_pair_on_failure "PT409"

assert_eq "Approval session committed" 0 "$A_STATUS"
assert_not_contains "Approval session observed the contender" "BARRIER TIMEOUT" "$A_OUT"
assert_eq "Request is approved" "approved" \
  "$(sql "select status from public.access_requests where id = '$REQ_APPROVE'")"
assert_eq "Approved user is recorded" "$INVITEE" \
  "$(sql "select approved_user_id from public.access_requests where id = '$REQ_APPROVE'")"
assert_eq "Membership created exactly once" 1 \
  "$(sql "select count(*) from public.clinic_members where user_id = '$INVITEE'")"
assert_contains "Concurrent rejection is refused" "PT409" "$B_OUT"
assert_eq "One approval audit entry" 1 "$(audit_count "$REQ_APPROVE" access_request_approved "$MARK")"
assert_eq "No rejection audit entry" 0 "$(audit_count "$REQ_APPROVE" access_request_rejected "$MARK")"
echo ""

# ---------------------------------------------------------------------------
# Test 7: Concurrent approval vs rejection — rejection wins
# ---------------------------------------------------------------------------
echo "Test 7: Concurrent approve/reject (rejection wins)"
REQ_REJECT=$(request_id_by_name "Reject Candidate")
psql_run > "$WORK_DIR/pre.log" 2>&1 <<PRE_SQL || { cat "$WORK_DIR/pre.log"; fail "Pre-race prepare failed"; }
begin;
$CLAIMS_SQL
select public.admin_prepare_staff('$ADMIN1', '$REQ_REJECT');
commit;
PRE_SQL
CLAIM_REJECT_ID=$(claim_id_by_email "concurrency61_reject@test.com")
assert_eq "Reservation exists before the race" 1 \
  "$(sql "select count(*) from internal.staff_provisioning where id = '$CLAIM_REJECT_ID'")"

MARK=$(sql "select now()")
run_pair 9107 \
  "$(reject_request_sql $ADMIN2 $REQ_REJECT 'rejection wins')" \
  "select public.admin_finish_staff('$ADMIN1', '$CLAIM_REJECT_ID', '$REJECTEE');"
dump_pair_on_failure "PT409"

assert_eq "Rejection session committed" 0 "$A_STATUS"
assert_not_contains "Rejection session observed the contender" "BARRIER TIMEOUT" "$A_OUT"
assert_eq "Request is rejected" "rejected" \
  "$(sql "select status from public.access_requests where id = '$REQ_REJECT'")"
assert_contains "Stale reservation finalization is refused" "PT409" "$B_OUT"
assert_eq "Rejected reservation created no membership" 0 \
  "$(sql "select count(*) from public.clinic_members where user_id = '$REJECTEE'")"
assert_eq "Rejected reservation created no profile" 0 \
  "$(sql "select count(*) from public.users where id = '$REJECTEE'")"
assert_eq "Reservation was cancelled" 0 \
  "$(sql "select count(*) from internal.staff_provisioning where id = '$CLAIM_REJECT_ID'")"
assert_eq "One rejection audit entry" 1 "$(audit_count "$REQ_REJECT" access_request_rejected "$MARK")"
assert_eq "No approval audit entry" 0 "$(audit_count "$REQ_REJECT" access_request_approved "$MARK")"
echo ""

# ---------------------------------------------------------------------------
# Test 8: Superseded reservation cannot create a membership
# A direct reservation is superseded when the same person later submits an
# access request; the superseded claim must not be finalizable.
# ---------------------------------------------------------------------------
echo "Test 8: Superseded reservation"
sql "delete from internal.staff_provisioning where email = 'concurrency61_superseded@test.com'" > /dev/null
sql "delete from public.access_requests where email = 'concurrency61_superseded@test.com'" > /dev/null

psql_run > "$WORK_DIR/sup1.log" 2>&1 <<SUP1_SQL || { cat "$WORK_DIR/sup1.log"; fail "Direct prepare failed"; }
begin;
$CLAIMS_SQL
select public.admin_prepare_staff('$ADMIN1', null, 'concurrency61_superseded@test.com', 'Superseded Staff', null);
commit;
SUP1_SQL
STALE_CLAIM=$(claim_id_by_email "concurrency61_superseded@test.com")

REQ_SUP=$(sql "insert into public.access_requests (clinic_id, email, full_name, status)
  values ('$CLINIC', 'concurrency61_superseded@test.com', 'Superseded Staff', 'pending') returning id")

psql_run > "$WORK_DIR/sup2.log" 2>&1 <<SUP2_SQL || { cat "$WORK_DIR/sup2.log"; fail "Request prepare failed"; }
begin;
$CLAIMS_SQL
select public.admin_prepare_staff('$ADMIN1', '$REQ_SUP');
commit;
SUP2_SQL
FRESH_CLAIM=$(claim_id_by_email "concurrency61_superseded@test.com")

if [ "$STALE_CLAIM" != "$FRESH_CLAIM" ]; then
  pass "Reservation was superseded by the newer access request"
else
  fail "Reservation was not superseded (claim id unchanged: $STALE_CLAIM)"
fi

STALE_FINISH=$(psql_run <<STALE_SQL || true
begin;
$CLAIMS_SQL
select public.admin_finish_staff('$ADMIN1', '$STALE_CLAIM', '$SUPERSEDED');
commit;
STALE_SQL
)
assert_contains "Superseded reservation cannot finalize" "PT409" "$STALE_FINISH"
assert_eq "Superseded reservation created no membership" 0 \
  "$(sql "select count(*) from public.clinic_members where user_id = '$SUPERSEDED'")"
assert_eq "Exactly one reservation remains" 1 \
  "$(sql "select count(*) from internal.staff_provisioning where email = 'concurrency61_superseded@test.com'")"
assert_eq "Remaining reservation targets the newer request" "$REQ_SUP" \
  "$(sql "select request_id from internal.staff_provisioning where email = 'concurrency61_superseded@test.com'")"
echo ""

# ---------------------------------------------------------------------------
# Test 9: Duplicate concurrent provisioning yields one reservation and one invite
# ---------------------------------------------------------------------------
echo "Test 9: Duplicate concurrent provisioning"
sql "delete from internal.staff_provisioning where email = 'concurrency61_dup@test.com'" > /dev/null
MARK=$(sql "select now()")
run_pair 9109 \
  "select public.admin_prepare_staff('$ADMIN1', null, 'concurrency61_dup@test.com', 'Duplicate Staff', null);" \
  "select public.admin_prepare_staff('$ADMIN2', null, 'concurrency61_dup@test.com', 'Duplicate Staff', null);"
dump_pair_on_failure ""

assert_eq "Both prepares committed" "0 0" "$A_STATUS $B_STATUS"
assert_not_contains "First prepare observed the contender" "BARRIER TIMEOUT" "$A_OUT"
assert_eq "Exactly one reservation" 1 \
  "$(sql "select count(*) from internal.staff_provisioning where email = 'concurrency61_dup@test.com'")"
assert_contains "First prepare takes the invitation lease" '"send_invite": true' "$A_OUT"
assert_contains "Second prepare does not re-invite" '"send_invite": false' "$B_OUT"
assert_eq "One reservation audit entry" 1 \
  "$(audit_count "$(claim_id_by_email 'concurrency61_dup@test.com')" staff_provisioning_reserved "$MARK")"
echo ""

# ---------------------------------------------------------------------------
# Test 10: Expired invitation lease is recoverable, active lease is not reissued
# ---------------------------------------------------------------------------
echo "Test 10: Expired invitation lease recovery"
sql "delete from internal.staff_provisioning where email = 'concurrency61_lease@test.com'" > /dev/null
sql "insert into internal.staff_provisioning (email, full_name, direct, invite_lease_until)
     values ('concurrency61_lease@test.com', 'Lease Staff', true, now() - interval '120 seconds')" > /dev/null

EXPIRED_RESULT=$(psql_run <<EXPIRED_SQL
begin;
$CLAIMS_SQL
select public.admin_prepare_staff('$ADMIN1', null, 'concurrency61_lease@test.com', 'Lease Staff', null);
commit;
EXPIRED_SQL
)
assert_contains "Expired lease grants a new invitation" '"send_invite": true' "$EXPIRED_RESULT"

ACTIVE_RESULT=$(psql_run <<ACTIVE_SQL
begin;
$CLAIMS_SQL
select public.admin_prepare_staff('$ADMIN1', null, 'concurrency61_lease@test.com', 'Lease Staff', null);
commit;
ACTIVE_SQL
)
assert_contains "Active lease suppresses a duplicate invitation" '"send_invite": false' "$ACTIVE_RESULT"
echo ""

# ---------------------------------------------------------------------------
# Test 11: Interrupted invitation recovers once the Auth identity exists
# ---------------------------------------------------------------------------
echo "Test 11: Interrupted invitation recovery"
sql "delete from internal.staff_provisioning where email = 'concurrency61_lease@test.com'" > /dev/null
sql "insert into internal.staff_provisioning (email, full_name, direct, invite_lease_until)
     values ('concurrency61_lease@test.com', 'Lease Staff', true, now() - interval '120 seconds')" > /dev/null
sql "insert into auth.users (id, email, encrypted_password, email_confirmed_at)
     values ('c0000000-0000-0000-0000-000000000008', 'concurrency61_lease@test.com', 'x', now())
     on conflict (id) do nothing" > /dev/null

RECOVER_RESULT=$(psql_run <<RECOVER_SQL
begin;
$CLAIMS_SQL
select public.admin_prepare_staff('$ADMIN1', null, 'concurrency61_lease@test.com', 'Lease Staff', null);
commit;
RECOVER_SQL
)
assert_contains "Interrupted reservation reports the new Auth identity" \
  '"user_id": "c0000000-0000-0000-0000-000000000008"' "$RECOVER_RESULT"

RECOVER_CLAIM=$(claim_id_by_email "concurrency61_lease@test.com")
RECOVER_FINISH=$(psql_run <<RECOVER_FINISH_SQL
begin;
$CLAIMS_SQL
select public.admin_finish_staff('$ADMIN1', '$RECOVER_CLAIM', 'c0000000-0000-0000-0000-000000000008');
commit;
RECOVER_FINISH_SQL
)
assert_contains "Interrupted provisioning completes" '"user_id": "c0000000-0000-0000-0000-000000000008"' "$RECOVER_FINISH"
assert_eq "Recovered membership exists" 1 \
  "$(sql "select count(*) from public.clinic_members where user_id = 'c0000000-0000-0000-0000-000000000008'")"
assert_eq "Reservation is marked complete" "t" \
  "$(sql "select completed_user_id is not null from internal.staff_provisioning where id = '$RECOVER_CLAIM'")"
echo ""

# ---------------------------------------------------------------------------
# Test 12: Mismatched Auth identity cannot finalize a reservation
# ---------------------------------------------------------------------------
echo "Test 12: Mismatched Auth identity"
sql "delete from internal.staff_provisioning where email = 'concurrency61_mismatch@test.com'" > /dev/null
psql_run > "$WORK_DIR/mismatch.log" 2>&1 <<MISMATCH_PREP || { cat "$WORK_DIR/mismatch.log"; fail "Mismatch prepare failed"; }
begin;
$CLAIMS_SQL
select public.admin_prepare_staff('$ADMIN1', null, 'concurrency61_mismatch@test.com', 'Mismatch Staff', null);
commit;
MISMATCH_PREP
MISMATCH_CLAIM=$(claim_id_by_email "concurrency61_mismatch@test.com")

MISMATCH_RESULT=$(psql_run <<MISMATCH_SQL || true
begin;
$CLAIMS_SQL
select public.admin_finish_staff('$ADMIN1', '$MISMATCH_CLAIM', '$INVITEE');
commit;
MISMATCH_SQL
)
assert_contains "Mismatched identity is refused" "PT409" "$MISMATCH_RESULT"
assert_eq "Mismatched reservation was not completed" "t" \
  "$(sql "select completed_user_id is null from internal.staff_provisioning where id = '$MISMATCH_CLAIM'")"
assert_eq "Mismatched finalization created no membership" 0 \
  "$(sql "select count(*) from public.clinic_members cm join auth.users au on au.id = cm.user_id
          where au.email = 'concurrency61_mismatch@test.com'")"
echo ""

# ---------------------------------------------------------------------------
# Test 13: Concurrent attempts to deactivate the Super Admin
# ---------------------------------------------------------------------------
echo "Test 13: Concurrent Super Admin deactivation attempts"
MARK=$(sql "select now()")
run_pair 9113 \
  "$(change_staff_sql $ADMIN1 $SUPER deactivate)" \
  "$(change_staff_sql $ADMIN2 $SUPER deactivate)"
dump_pair_on_failure "PT400"

assert_contains "First Super Admin attempt is refused" "PT400" "$A_OUT"
assert_contains "Second Super Admin attempt is refused" "PT400" "$B_OUT"
assert_eq "Super Admin remains active" "active" "$(member_status "$SUPER")"
assert_eq "Super Admin role is intact" "super_admin" "$(member_role "$SUPER")"
assert_eq "Super Admin is not banned" "f" "$(auth_banned "$SUPER")"
assert_eq "No deactivation audit entry for the Super Admin" 0 \
  "$(audit_count "$SUPER" staff_deactivated "$MARK")"
echo ""

# ---------------------------------------------------------------------------
# Phase 9.3 Patient File Deletion Retry Concurrency Fixtures
# ---------------------------------------------------------------------------
RETRY_PAT="c0000000-0000-0000-0000-000000000101"
RETRY_FILE="c0000000-0000-0000-0000-000000000102"
RETRY_JOB="c0000000-0000-0000-0000-000000000103"

psql_run > /dev/null 2>&1 <<RETRY_SETUP_SQL
begin;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
delete from internal.patient_file_deletions where id = '$RETRY_JOB';
delete from public.patient_files where id = '$RETRY_FILE';
delete from public.patients where id = '$RETRY_PAT';

insert into public.patients (id, op_number, full_name, phone, created_at)
values ('$RETRY_PAT', 'CONC-93-001', 'Retry Concurrency Patient', '+1 555-9301', now());

insert into public.patient_files (
  id, patient_id, category, original_file_name, storage_path, mime_type, file_size,
  upload_status, uploaded_by, operation_id, finalized_at
) values (
  '$RETRY_FILE', '$RETRY_PAT', 'document', 'retry-conc.pdf',
  '$RETRY_PAT/$RETRY_FILE.pdf', 'application/pdf', 100,
  'finalized', '$ADMIN1', gen_random_uuid(), now() - interval '1 day'
);

insert into internal.patient_file_deletions (
  id, file_id, patient_id, storage_path, requested_by, reason, status, attempts
) values (
  '$RETRY_JOB', '$RETRY_FILE', '$RETRY_PAT',
  '$RETRY_PAT/$RETRY_FILE.pdf', '$ADMIN1', 'concurrency test', 'failed', 5
);
update public.patient_files set upload_status = 'deletion_pending' where id = '$RETRY_FILE';
commit;
RETRY_SETUP_SQL

# ---------------------------------------------------------------------------
# Test 14: Demoting an admin while they concurrently retry a deletion job
# ---------------------------------------------------------------------------
echo "Test 14: Demoted admin loses retry_failed_patient_file_deletion at the lock boundary"
MARK=$(sql "select now()")
run_pair 9114 \
  "$(change_staff_sql $SUPER $ADMIN1 demote_to_staff)" \
  "$(retry_deletion_sql $ADMIN1 $RETRY_JOB)"
dump_pair_on_failure "PT403"

assert_contains "Demoted admin retry is refused" "PT403" "$B_OUT"
assert_eq "Job remains failed after demoted retry" "failed" \
  "$(sql "select status from internal.patient_file_deletions where id = '$RETRY_JOB'")"
assert_eq "No retry audit event recorded for demoted admin" 0 \
  "$(audit_count "$RETRY_FILE" patient_file_deletion_retried "$MARK")"

psql_run > /dev/null <<SQL
begin;
select set_config('request.jwt.claims', '{"sub":"$SUPER","role":"authenticated"}', true);
select public.change_clinic_staff('$ADMIN1', 'promote_to_admin');
commit;
SQL
echo ""

# ---------------------------------------------------------------------------
# Test 15: Deactivating an admin while they concurrently retry a deletion job
# ---------------------------------------------------------------------------
echo "Test 15: Deactivated admin loses retry_failed_patient_file_deletion at the lock boundary"
MARK=$(sql "select now()")
run_pair 9115 \
  "$(change_staff_sql $SUPER $ADMIN1 deactivate)" \
  "$(retry_deletion_sql $ADMIN1 $RETRY_JOB)"
dump_pair_on_failure "PT403"

assert_contains "Deactivated admin retry is refused" "PT403" "$B_OUT"
assert_eq "Job remains failed after deactivated retry" "failed" \
  "$(sql "select status from internal.patient_file_deletions where id = '$RETRY_JOB'")"
assert_eq "No retry audit event recorded for deactivated admin" 0 \
  "$(audit_count "$RETRY_FILE" patient_file_deletion_retried "$MARK")"

psql_run > /dev/null <<SQL
begin;
select set_config('request.jwt.claims', '{"sub":"$SUPER","role":"authenticated"}', true);
select public.change_clinic_staff('$ADMIN1', 'reactivate');
commit;
SQL
echo ""

# ---------------------------------------------------------------------------
# Test 16: Concurrent retry_failed_patient_file_deletion calls on the same failed job
# ---------------------------------------------------------------------------
echo "Test 16: Concurrent retry_failed_patient_file_deletion produces exactly one retry and one audit event"
MARK=$(sql "select now()")
run_pair 9116 \
  "$(retry_deletion_sql $ADMIN1 $RETRY_JOB)" \
  "$(retry_deletion_sql $ADMIN2 $RETRY_JOB)"

assert_contains "First concurrent retry succeeds" "t" "$A_OUT"
assert_contains "Second concurrent retry is rejected" "PT404" "$B_OUT"
assert_eq "Job transitions to pending" "pending" \
  "$(sql "select status from internal.patient_file_deletions where id = '$RETRY_JOB'")"
assert_eq "Job attempts reset to 0" 0 \
  "$(sql "select attempts from internal.patient_file_deletions where id = '$RETRY_JOB'")"
assert_eq "Exactly one retry audit event recorded" 1 \
  "$(audit_count "$RETRY_FILE" patient_file_deletion_retried "$MARK")"
echo ""

# ---------------------------------------------------------------------------
# Cleanup
# ---------------------------------------------------------------------------
echo "Cleaning up fixtures..."

psql_run > "$WORK_DIR/cleanup.log" 2>&1 <<CLEANUP_SQL || { cat "$WORK_DIR/cleanup.log"; echo "FIXTURE CLEANUP FAILED"; exit 1; }
begin;
select set_config('dentallife.allow_super_admin_transfer', 'on', true);

delete from internal.patient_file_deletions where id = '$RETRY_JOB';
delete from public.patient_files where id = '$RETRY_FILE';
delete from public.patients where id = '$RETRY_PAT';

update public.clinic_members set role = 'admin'
  where role = 'super_admin' and user_id in ($ALL_IDS);

delete from internal.staff_provisioning where email like 'concurrency61_%@test.com';
delete from public.access_requests where email like 'concurrency61_%@test.com';
delete from public.clinic_members where user_id in ($ALL_IDS, 'c0000000-0000-0000-0000-000000000008');
delete from public.users where id in ($ALL_IDS, 'c0000000-0000-0000-0000-000000000008');
delete from auth.users where id in ($ALL_IDS, 'c0000000-0000-0000-0000-000000000008');
commit;
CLEANUP_SQL

echo ""
echo "=== Results ==="
echo "Passed: $PASS_COUNT"
echo "Failed: $FAIL_COUNT"
echo ""

if [ "$FAIL_COUNT" -gt 0 ]; then
  echo "CONCURRENCY SUITE FAILED"
  exit 1
fi

echo "ALL CONCURRENCY TESTS PASSED"
