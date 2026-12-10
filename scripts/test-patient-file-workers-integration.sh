#!/usr/bin/env bash
# Phase 9.3: Real Local Storage, PostgreSQL, Pagination & Accelerated pg_cron Integration Tests
#
# Verifies:
#   1. Real local Storage + PostgreSQL concurrent upload, reconciliation, finalization, and cleanup.
#   2. Mutation-boundary protection when Storage objects exist or files are finalized.
#   3. Paginated dry-run reconciliation covering >200 expired reservations with persistent scan cursor.
#   4. Actual scheduled HTTP delivery via pg_cron + pg_net with Vault secrets and authenticated worker execution.
#
# Run: ./scripts/test-patient-file-workers-integration.sh
# Requires: a running local Supabase stack (never a remote/production database).

set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib/local-supabase.sh
source "$SCRIPT_DIR/lib/local-supabase.sh"

resolve_local_supabase

echo "=== Phase 9.3 Patient File Workers Integration Suite ==="
echo "API: $API_URL"
if [ -n "$DB_URL" ]; then
  echo "Database: loopback database URL"
else
  echo "Database container: $DB_CONTAINER"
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

assert_ge() {
  local label="$1" min="$2" actual="$3"
  if [ "$actual" -ge "$min" ] 2>/dev/null; then
    pass "$label"
  else
    fail "$label (expected >= '$min', got '$actual')"
  fi
}

json_field() {
  node -e '
let s = "";
process.stdin.on("data", (d) => (s += d)).on("end", () => {
  try {
    let value = JSON.parse(s);
    for (const key of process.argv[1].split(".")) value = value == null ? undefined : value[key];
    process.stdout.write(value == null ? "" : String(value));
  } catch {
    process.stdout.write("");
  }
});' "$1"
}

WORK_DIR=$(mktemp -d)
WORKER_SECRET="p93-local-worker-secret-$(date +%s)"
TEST_EMAIL="p93.integration.$(date +%s)@test.com"
TEST_PASSWORD="TestPassword123!"
PAT_ID="e9300000-0000-4000-8000-000000000001"
PAG_PAT_ID="e9300000-0000-4000-8000-000000000002"
RACE_PAT_ID="e9300000-0000-4000-8000-000000000003"
FN_SERVE_PID=""
TEST_USER_ID=""
CRON_JOB_NAME="test-p93-accelerated-reconciliation"

cleanup() {
  local test_status=$? cleanup_status=0 fixture_paths
  set +e
  if [ -n "$FN_SERVE_PID" ]; then
    kill "$FN_SERVE_PID" 2>/dev/null || true
    wait "$FN_SERVE_PID" 2>/dev/null || true
  fi
  if ! fixture_paths=$(sql "select coalesce(json_agg(name), '[]'::json) from storage.objects
    where bucket_id = 'patient-files' and split_part(name, '/', 1) in ('$PAT_ID', '$PAG_PAT_ID', '$RACE_PAT_ID')"); then
    echo "Failed to enumerate the synthetic Storage objects: $fixture_paths" >&2
    cleanup_status=1
  elif [ "$fixture_paths" != '[]' ]; then
    curl --fail --silent --show-error -X DELETE "$API_URL/storage/v1/object/patient-files" \
      -H "Authorization: Bearer $SERVICE_ROLE_KEY" -H "apikey: $SERVICE_ROLE_KEY" \
      -H 'Content-Type: application/json' -d "{\"prefixes\":$fixture_paths}" >/dev/null || cleanup_status=1
  fi

  if ! psql_run > "$WORK_DIR/cleanup.log" 2>&1 <<CLEANUP_SQL
begin;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do \$\$
begin
  perform cron.unschedule('$CRON_JOB_NAME');
exception when others then null;
end \$\$;
delete from vault.secrets where name in ('dentallife_project_url', 'dentallife_patient_file_worker_secret');
delete from internal.patient_file_reconciliation_state where scan_key = 'expired_reservations';
delete from internal.patient_file_deletions where patient_id in ('$PAT_ID', '$PAG_PAT_ID', '$RACE_PAT_ID');
delete from public.patient_files where patient_id in ('$PAT_ID', '$PAG_PAT_ID', '$RACE_PAT_ID');
delete from public.patients where id in ('$PAT_ID', '$PAG_PAT_ID', '$RACE_PAT_ID');
do \$\$
begin
  if exists (select 1 from storage.objects where bucket_id = 'patient-files'
    and split_part(name, '/', 1) in ('$PAT_ID', '$PAG_PAT_ID', '$RACE_PAT_ID')) then
    raise exception 'Synthetic Storage fixture remains after API teardown';
  end if;
end \$\$;
commit;
CLEANUP_SQL
  then
    cat "$WORK_DIR/cleanup.log" >&2
    cleanup_status=1
  fi
  if [ -n "$TEST_USER_ID" ]; then
    if ! psql_run > "$WORK_DIR/cleanup.log" 2>&1 <<USER_CLEANUP_SQL
begin;
delete from public.clinic_members where user_id = '$TEST_USER_ID';
delete from public.users where id = '$TEST_USER_ID';
delete from auth.users where id = '$TEST_USER_ID';
commit;
USER_CLEANUP_SQL
    then
      cat "$WORK_DIR/cleanup.log" >&2
      cleanup_status=1
    fi
  fi
  rm -rf "$WORK_DIR"
  if [ "$test_status" -ne 0 ]; then exit "$test_status"; fi
  exit "$cleanup_status"
}
trap cleanup EXIT

# Start local Edge Runtime with known worker secret
cat > "$WORK_DIR/functions.env" <<EOF
PATIENT_FILE_WORKER_SECRET=$WORKER_SECRET
EOF
supabase functions serve --env-file "$WORK_DIR/functions.env" > "$WORK_DIR/functions.log" 2>&1 &
FN_SERVE_PID=$!

# Wait for functions endpoint to accept our freshly injected worker secret
READY=0
for _ in $(seq 1 40); do
  CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API_URL/functions/v1/patient-file-cleanup" \
    -H "Content-Type: application/json" \
    -H "x-worker-secret: $WORKER_SECRET" \
    -d '{}' || true)
  if [ "$CODE" = "200" ]; then
    READY=1
    break
  fi
  sleep 0.5
done
if [ "$READY" -ne 1 ]; then
  echo "ERROR: Local Edge Functions failed to become ready with worker secret"
  cat "$WORK_DIR/functions.log"
  exit 1
fi
pass "Cleanup worker authenticates with x-worker-secret"

# Create synthetic admin user via Auth API
CREATE_RES=$(curl -s -X POST "$API_URL/auth/v1/admin/users" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\",\"email_confirm\":true}")
TEST_USER_ID=$(printf '%s' "$CREATE_RES" | json_field id)
if [ -z "$TEST_USER_ID" ]; then
  echo "ERROR: Failed to create synthetic admin user: $CREATE_RES"
  exit 1
fi

psql_run > /dev/null 2>&1 <<SETUP_SQL
begin;
insert into public.users (id, full_name) values ('$TEST_USER_ID', 'P93 Integration Admin');
insert into public.clinic_members (clinic_id, user_id, role, status)
values ('00000000-0000-0000-0000-000000000001', '$TEST_USER_ID', 'admin', 'active');
delete from internal.patient_file_deletions where patient_id in ('$PAT_ID', '$PAG_PAT_ID', '$RACE_PAT_ID');
delete from public.patient_files where patient_id in ('$PAT_ID', '$PAG_PAT_ID', '$RACE_PAT_ID');
delete from public.patients where id in ('$PAT_ID', '$PAG_PAT_ID', '$RACE_PAT_ID');
insert into public.patients (id, op_number, full_name, phone, created_at) values
  ('$PAT_ID', 'INT-93-001', 'Integration Patient 1', '+1 555-9311', now()),
  ('$PAG_PAT_ID', 'INT-93-002', 'Integration Pagination Patient', '+1 555-9312', now()),
  ('$RACE_PAT_ID', 'INT-93-003', 'Integration Race Patient', '+1 555-9313', now());
commit;
SETUP_SQL

SIGNIN_RES=$(curl -s -X POST "$API_URL/auth/v1/token?grant_type=password" \
  -H "apikey: $ANON_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\"}")
USER_JWT=$(printf '%s' "$SIGNIN_RES" | json_field access_token)
if [ -z "$USER_JWT" ]; then
  echo "ERROR: Failed to sign in synthetic user"
  exit 1
fi

echo "1) Real Storage + PostgreSQL upload, reconciliation, finalization, and cleanup"
OP_ID=$(node -e 'console.log(crypto.randomUUID())')
RESERVE_RES=$(curl -s -X POST "$API_URL/rest/v1/rpc/reserve_patient_file" \
  -H "apikey: $ANON_KEY" \
  -H "Authorization: Bearer $USER_JWT" \
  -H "Content-Type: application/json" \
  -d "{\"p_operation_id\":\"$OP_ID\",\"p_patient_id\":\"$PAT_ID\",\"p_category\":\"document\",\"p_original_file_name\":\"real-upload.pdf\",\"p_mime_type\":\"application/pdf\",\"p_declared_size\":16}")
FILE_ID=$(printf '%s' "$RESERVE_RES" | json_field file_id)
STORAGE_PATH=$(printf '%s' "$RESERVE_RES" | json_field storage_path)
assert_eq "Reserved patient file" "reserved" "$(printf '%s' "$RESERVE_RES" | json_field upload_status)"

# Backdate reservation past 60m grace period, then upload real object to Storage API
sql "update public.patient_files set reserved_at = now() - interval '3 days' where id = '$FILE_ID'" > /dev/null
UPLOAD_CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API_URL/storage/v1/object/patient-files/$STORAGE_PATH" \
  -H "apikey: $ANON_KEY" \
  -H "Authorization: Bearer $USER_JWT" \
  -H "Content-Type: application/pdf" \
  --data-binary '%PDF-1.4 test')
assert_eq "Uploaded real PDF object to local Storage API" "200" "$UPLOAD_CODE"

# Clear any prior cursor and run reconciliation with apply=true
sql "delete from internal.patient_file_reconciliation_state where scan_key = 'expired_reservations'" > /dev/null
RECON_RES=$(curl -s -X POST "$API_URL/functions/v1/patient-file-reconciliation?apply=true&grace_minutes=60&limit=50" \
  -H "Content-Type: application/json" \
  -H "x-worker-secret: $WORKER_SECRET" \
  -d '{}')
assert_eq "Reconciliation does not enqueue expired reservation when Storage object exists" "0" \
  "$(printf '%s' "$RECON_RES" | json_field expired_reservations.enqueued)"

# Stage and finalize the file
STAGE_RES=$(curl -s -X POST "$API_URL/rest/v1/rpc/mark_patient_file_staged" \
  -H "apikey: $ANON_KEY" \
  -H "Authorization: Bearer $USER_JWT" \
  -H "Content-Type: application/json" \
  -d "{\"p_file_id\":\"$FILE_ID\"}")
assert_eq "Staged uploaded file" "ok" "$(printf '%s' "$STAGE_RES" | json_field outcome)"

FIN_RES=$(curl -s -X POST "$API_URL/rest/v1/rpc/finalize_patient_file" \
  -H "apikey: $ANON_KEY" \
  -H "Authorization: Bearer $USER_JWT" \
  -H "Content-Type: application/json" \
  -d "{\"p_file_id\":\"$FILE_ID\"}")
assert_eq "Finalized uploaded file" "ok" "$(printf '%s' "$FIN_RES" | json_field outcome)"

# Request deletion and run cleanup worker
DEL_RES=$(curl -s -X POST "$API_URL/rest/v1/rpc/request_patient_file_deletion" \
  -H "apikey: $ANON_KEY" \
  -H "Authorization: Bearer $USER_JWT" \
  -H "Content-Type: application/json" \
  -d "{\"p_file_id\":\"$FILE_ID\",\"p_reason\":\"integration cleanup\"}")
assert_eq "Requested deletion of finalized file" "ok" "$(printf '%s' "$DEL_RES" | json_field outcome)"

CLEAN_RES=$(curl -s -X POST "$API_URL/functions/v1/patient-file-cleanup" \
  -H "Content-Type: application/json" \
  -H "x-worker-secret: $WORKER_SECRET" \
  -d '{}')
assert_eq "Cleanup worker completed deletion job" "1" "$(printf '%s' "$CLEAN_RES" | json_field completed)"
assert_eq "Cleanup worker had zero failures" "0" "$(printf '%s' "$CLEAN_RES" | json_field failed)"

OBJ_AFTER=$(curl -s -o /dev/null -w '%{http_code}' -X GET "$API_URL/storage/v1/object/patient-files/$STORAGE_PATH" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY")
if [ "$OBJ_AFTER" = "400" ] || [ "$OBJ_AFTER" = "404" ]; then
  pass "Storage object removed from local Storage bucket ($OBJ_AFTER)"
else
  fail "Expected Storage object to be removed (got HTTP $OBJ_AFTER)"
fi
assert_eq "Metadata row removed after cleanup" "0" \
  "$(sql "select count(*) from public.patient_files where id = '$FILE_ID'")"

echo ""
echo "2) Concurrent finalization vs enqueue_orphaned_patient_file_deletion lock boundary"
RACE_OP_ID=$(node -e 'console.log(crypto.randomUUID())')
RACE_RESERVE_RES=$(curl -s -X POST "$API_URL/rest/v1/rpc/reserve_patient_file" \
  -H "apikey: $ANON_KEY" \
  -H "Authorization: Bearer $USER_JWT" \
  -H "Content-Type: application/json" \
  -d "{\"p_operation_id\":\"$RACE_OP_ID\",\"p_patient_id\":\"$RACE_PAT_ID\",\"p_category\":\"document\",\"p_original_file_name\":\"race.pdf\",\"p_mime_type\":\"application/pdf\",\"p_declared_size\":16}")
RACE_FILE_ID=$(printf '%s' "$RACE_RESERVE_RES" | json_field file_id)
RACE_PATH=$(printf '%s' "$RACE_RESERVE_RES" | json_field storage_path)
sql "update public.patient_files set reserved_at = now() - interval '3 days' where id = '$RACE_FILE_ID'" > /dev/null

RACE_UPLOAD_CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API_URL/storage/v1/object/patient-files/$RACE_PATH" \
  -H "apikey: $ANON_KEY" \
  -H "Authorization: Bearer $USER_JWT" \
  -H "Content-Type: application/pdf" \
  --data-binary '%PDF-1.4 test')
assert_eq "Uploaded race PDF object to local Storage API" "200" "$RACE_UPLOAD_CODE"

# Hold row lock while finalizing; concurrent enqueue must block and then fail
psql_run > "$WORK_DIR/race_leader.log" 2>&1 <<RACE_LEADER &
begin;
select set_config('request.jwt.claims', '{"sub":"$TEST_USER_ID","role":"authenticated"}', true);
set local role authenticated;
select public.mark_patient_file_staged('$RACE_FILE_ID'::uuid);
select public.finalize_patient_file('$RACE_FILE_ID'::uuid);
select pg_sleep(1.5);
commit;
RACE_LEADER
RACE_LEADER_PID=$!

sleep 0.4
RACE_ENQUEUE_OUT=$(psql_run 2>&1 <<RACE_ENQUEUE || true
begin;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.enqueue_orphaned_patient_file_deletion(
  '$RACE_FILE_ID'::uuid, '$RACE_PAT_ID'::uuid, '$RACE_PATH', null, 'abandoned_reservation', 60
);
commit;
RACE_ENQUEUE
)
wait "$RACE_LEADER_PID"

if printf '%s' "$RACE_ENQUEUE_OUT" | grep -q "Cannot delete staged, finalized, or archived clinical files"; then
  pass "Concurrent enqueue blocked and rejected after finalization"
else
  fail "Expected finalization protection error (got: $RACE_ENQUEUE_OUT)"
fi
assert_eq "Finalized file status preserved" "finalized" \
  "$(sql "select upload_status from public.patient_files where id = '$RACE_FILE_ID'")"

echo ""
echo "3) Paginated dry-run reconciliation across >200 records (210 expired reservations)"
psql_run > /dev/null 2>&1 <<PAG_SETUP
begin;
delete from internal.patient_file_reconciliation_state where scan_key = 'expired_reservations';
insert into public.patient_files (
  id, patient_id, category, original_file_name, storage_path, mime_type, file_size,
  upload_status, uploaded_by, operation_id, reserved_at
)
select
  gen_random_uuid(),
  '$PAG_PAT_ID'::uuid,
  'document',
  'pag-' || g || '.pdf',
  '$PAG_PAT_ID/' || gen_random_uuid()::text || '.pdf',
  'application/pdf',
  100,
  'reserved',
  '$TEST_USER_ID'::uuid,
  gen_random_uuid(),
  (now() - interval '4 days') + (g * interval '1 second')
from generate_series(1, 210) as g;
commit;
PAG_SETUP

P1=$(curl -s -X POST "$API_URL/functions/v1/patient-file-reconciliation?apply=false&grace_minutes=60&limit=100" \
  -H "Content-Type: application/json" -H "x-worker-secret: $WORKER_SECRET" -d '{}')
assert_eq "Dry-run page 1 found 100 records" "100" "$(printf '%s' "$P1" | json_field expired_reservations.found)"
assert_eq "Dry-run page 1 is bounded" "true" "$(printf '%s' "$P1" | json_field bounded)"
assert_eq "Dry-run page 1 enqueued 0" "0" "$(printf '%s' "$P1" | json_field expired_reservations.enqueued)"
CURSOR_1=$(sql "select cursor_id from internal.patient_file_reconciliation_state where scan_key = 'expired_reservations'")
if [ -n "$CURSOR_1" ]; then
  pass "Persistent scan cursor saved after page 1"
else
  fail "Expected non-null persistent scan cursor after page 1"
fi

P2=$(curl -s -X POST "$API_URL/functions/v1/patient-file-reconciliation?apply=false&grace_minutes=60&limit=100" \
  -H "Content-Type: application/json" -H "x-worker-secret: $WORKER_SECRET" -d '{}')
assert_eq "Dry-run page 2 found 100 records" "100" "$(printf '%s' "$P2" | json_field expired_reservations.found)"
assert_eq "Dry-run page 2 is bounded" "true" "$(printf '%s' "$P2" | json_field bounded)"
CURSOR_2=$(sql "select cursor_id from internal.patient_file_reconciliation_state where scan_key = 'expired_reservations'")
if [ -n "$CURSOR_2" ] && [ "$CURSOR_2" != "$CURSOR_1" ]; then
  pass "Persistent scan cursor advanced after page 2"
else
  fail "Expected scan cursor to advance after page 2 ($CURSOR_1 -> $CURSOR_2)"
fi

P3=$(curl -s -X POST "$API_URL/functions/v1/patient-file-reconciliation?apply=false&grace_minutes=60&limit=100" \
  -H "Content-Type: application/json" -H "x-worker-secret: $WORKER_SECRET" -d '{}')
P3_FOUND=$(printf '%s' "$P3" | json_field expired_reservations.found)
assert_ge "Dry-run page 3 covered remaining >=10 records" 10 "$P3_FOUND"
assert_eq "Dry-run page 3 enqueued 0" "0" "$(printf '%s' "$P3" | json_field expired_reservations.enqueued)"
assert_eq "Persistent scan cursor reset on completion" "t" \
  "$(sql "select cursor_id is null and last_completed_at is not null from internal.patient_file_reconciliation_state where scan_key = 'expired_reservations'")"
assert_eq "Zero deletion jobs created across >200 dry-run records" "0" \
  "$(sql "select count(*) from internal.patient_file_deletions where patient_id = '$PAG_PAT_ID'")"

echo ""
echo "4) Accelerated local pg_cron schedule -> pg_net HTTP delivery -> authenticated worker execution"
API_PORT=$(node -e 'console.log(new URL(process.argv[1]).port || "80")' "$API_URL")
CRON_URL="http://host.docker.internal:$API_PORT"

# Verify pg_net can reach CRON_URL (on Linux CI, fall back to bridge gateway if needed)
PROBE_CODE=$(psql_run <<PROBE_SQL
select net.http_post('$CRON_URL/functions/v1/patient-file-cleanup', '{}'::jsonb);
PROBE_SQL
)
sleep 1
PROBE_STATUS=$(sql "select coalesce(status_code::text, '') from net._http_response where id = $PROBE_CODE")
if [ -z "$PROBE_STATUS" ]; then
  GATEWAY_IP=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.Gateway}} {{end}}' "$DB_CONTAINER" 2>/dev/null | awk '{print $1}')
  if [ -n "$GATEWAY_IP" ]; then
    CRON_URL="http://$GATEWAY_IP:$API_PORT"
  fi
fi

psql_run > /dev/null 2>&1 <<VAULT_SETUP
begin;
delete from vault.secrets where name in ('dentallife_project_url', 'dentallife_patient_file_worker_secret');
select vault.create_secret('$CRON_URL', 'dentallife_project_url');
select vault.create_secret('$WORKER_SECRET', 'dentallife_patient_file_worker_secret');
commit;
VAULT_SETUP

BEFORE_NET_ID=$(sql "select coalesce(max(id), 0) from net._http_response")
CRON_START=$(sql "select now()")

# Schedule accelerated 2-second cron job invoking internal.invoke_patient_file_reconciliation_worker()
sql "select cron.schedule('$CRON_JOB_NAME', '2 seconds', 'select internal.invoke_patient_file_reconciliation_worker();');" > /dev/null

DELIVERED=0
for _ in $(seq 1 20); do
  COUNT=$(sql "select count(*) from net._http_response where id > $BEFORE_NET_ID and status_code = 200 and content like '%\"dry_run\":true%'")
  if [ "$COUNT" -ge 1 ] 2>/dev/null; then
    DELIVERED=1
    break
  fi
  sleep 1
done

CRON_RUNS=$(sql "select count(*) from cron.job_run_details jrd join cron.job j on j.jobid = jrd.jobid where j.jobname = '$CRON_JOB_NAME' and jrd.start_time >= '$CRON_START'::timestamptz and jrd.status = 'succeeded'")
assert_ge "Accelerated pg_cron job executed successfully" 1 "$CRON_RUNS"
assert_eq "pg_cron delivered authenticated HTTP 200 dry-run to reconciliation worker" "1" "$DELIVERED"

DISPATCH_REQ_ID=$(sql "select header.value from net._http_response r cross join lateral jsonb_each_text(r.headers) header where r.id > $BEFORE_NET_ID and r.status_code = 200 and r.content like '%\"dry_run\":true%' and lower(header.key) = 'x-request-id' order by r.id limit 1")
if [ -n "$DISPATCH_REQ_ID" ]; then
  pass "Scheduled pg_net delivery returned correlation request_id ($DISPATCH_REQ_ID)"
else
  fail "Expected a correlation request_id in the scheduled pg_net response"
fi
if [ -n "$DISPATCH_REQ_ID" ] && grep -F 'patient_file_reconciliation_complete' "$WORK_DIR/functions.log" | grep -Fq "$DISPATCH_REQ_ID"; then
  pass "Worker runtime log recorded the matching correlation request_id"
else
  fail "Expected a matching correlation request_id in the worker runtime log"
fi

echo ""
echo "5) Operational diagnostics endpoint authorization and read-only snapshot"
UNAUTH_DIAG=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API_URL/rest/v1/rpc/get_operational_diagnostics" \
  -H "apikey: $ANON_KEY" -H 'Content-Type: application/json' -d '{}')
assert_eq "Operational diagnostics rejects unauthenticated caller" "401" "$UNAUTH_DIAG"

DIAG_RES=$(curl -s -X POST "$API_URL/rest/v1/rpc/get_operational_diagnostics" \
  -H "apikey: $ANON_KEY" \
  -H "Authorization: Bearer $USER_JWT" -H 'Content-Type: application/json' -d '{}')
if printf '%s' "$DIAG_RES" | grep -q '"patient_file_deletions"' && printf '%s' "$DIAG_RES" | grep -q '"vault_config"'; then
  pass "Operational diagnostics returns structured health snapshot to admin"
else
  fail "Unexpected operational diagnostics payload: $DIAG_RES"
fi
if printf '%s' "$DIAG_RES" | grep -q "$WORKER_SECRET"; then
  fail "Operational diagnostics leaked worker secret!"
else
  pass "Operational diagnostics does not expose worker secret"
fi

echo ""
echo "=== Results ==="
echo "Passed: $PASS_COUNT"
echo "Failed: $FAIL_COUNT"
echo ""

if [ "$FAIL_COUNT" -gt 0 ]; then
  echo "PATIENT FILE WORKERS INTEGRATION SUITE FAILED"
  exit 1
fi

echo "ALL PATIENT FILE WORKERS INTEGRATION TESTS PASSED"
