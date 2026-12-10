#!/usr/bin/env bash
# Phase 6.1: Auth Ban Compatibility Tests
#
# Verifies that writing auth.users.banned_until directly from the administrative
# transaction protocol behaves correctly against a real Supabase Auth service:
# already-issued access tokens, new sign-ins, refresh tokens, deactivation,
# reactivation and ban-duration precedence.
#
# Run: ./scripts/test-auth-ban-compatibility.sh
# Requires: a running local Supabase stack (never a remote/production project).

set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib/local-supabase.sh
source "$SCRIPT_DIR/lib/local-supabase.sh"

SESSION_TIMEOUT="${SESSION_TIMEOUT:-90}"

resolve_local_supabase

echo "=== Phase 6.1 Auth Ban Compatibility Tests ==="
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

WORK_DIR=$(mktemp -d)
trap 'rm -rf "$WORK_DIR"' EXIT

# Administrative RPCs require service_role JWT claims, not a PostgreSQL role.
SERVICE_CLAIMS="select set_config('request.jwt.claims', '{\"role\":\"service_role\"}', true);"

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

body_field() { json_field "$1" < "$2"; }

# ---------------------------------------------------------------------------
# Fixture
# ---------------------------------------------------------------------------
CLINIC="00000000-0000-0000-0000-000000000001"
ADMIN_ID="d0000000-0000-0000-0000-000000000001"
ADMIN_EMAIL="authban61_admin@test.com"
TEST_EMAIL="authban61_target@test.com"
TEST_PASSWORD="TestPassword123!"

purge_fixtures() {
  psql_run > /dev/null 2>&1 <<PURGE_SQL
begin;
update public.clinic_members set deactivated_by = null
  where deactivated_by in (
    select id from auth.users where lower(email) in (lower('$ADMIN_EMAIL'), lower('$TEST_EMAIL'))
  );
delete from public.clinic_members
  where user_id in (select id from auth.users where lower(email) in (lower('$ADMIN_EMAIL'), lower('$TEST_EMAIL')));
delete from public.users
  where id in (select id from auth.users where lower(email) in (lower('$ADMIN_EMAIL'), lower('$TEST_EMAIL')));
delete from internal.staff_provisioning
  where lower(email) in (lower('$ADMIN_EMAIL'), lower('$TEST_EMAIL'));
delete from auth.users where lower(email) in (lower('$ADMIN_EMAIL'), lower('$TEST_EMAIL'));
commit;
PURGE_SQL
}

echo "Setting up Auth fixture..."

purge_fixtures

CREATE_RESPONSE=$(curl -s -X POST "$API_URL/auth/v1/admin/users" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\",\"email_confirm\":true}")

TARGET_ID=$(printf '%s' "$CREATE_RESPONSE" | json_field id)
if [ -z "$TARGET_ID" ]; then
  echo "ERROR: failed to create the Auth fixture user: $CREATE_RESPONSE" >&2
  exit 1
fi

sql "insert into auth.users (id, email, encrypted_password, email_confirmed_at)
     values ('$ADMIN_ID', '$ADMIN_EMAIL', 'x', now())" > /dev/null
sql "insert into public.users (id, full_name) values ('$ADMIN_ID', 'Auth Ban Admin')" > /dev/null
sql "insert into public.clinic_members (clinic_id, user_id, role, status)
     values ('$CLINIC', '$ADMIN_ID', 'admin', 'active')" > /dev/null
sql "insert into public.users (id, full_name) values ('$TARGET_ID', 'Auth Ban Target')" > /dev/null
sql "insert into public.clinic_members (clinic_id, user_id, role, status)
     values ('$CLINIC', '$TARGET_ID', 'staff', 'active')" > /dev/null

echo "  Target user: $TARGET_ID"
echo ""

# Each helper writes the response body to $WORK_DIR/<name>.json and echoes the
# HTTP status code.
sign_in() {
  curl -s -o "$WORK_DIR/signin.json" -w '%{http_code}' \
    -X POST "$API_URL/auth/v1/token?grant_type=password" \
    -H "apikey: $ANON_KEY" \
    -H "Content-Type: application/json" \
    -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\"}"
}

refresh() {
  curl -s -o "$WORK_DIR/refresh.json" -w '%{http_code}' \
    -X POST "$API_URL/auth/v1/token?grant_type=refresh_token" \
    -H "apikey: $ANON_KEY" \
    -H "Content-Type: application/json" \
    -d "{\"refresh_token\":\"$1\"}"
}

get_user() {
  curl -s -o "$WORK_DIR/user.json" -w '%{http_code}' \
    -X GET "$API_URL/auth/v1/user" \
    -H "apikey: $ANON_KEY" \
    -H "Authorization: Bearer $1"
}

change_status() {
  psql_run > /dev/null 2>&1 <<SQL || true
begin;
select set_config('request.jwt.claims', '{"sub":"$ADMIN_ID","role":"authenticated"}', true);
select public.change_clinic_staff('$TARGET_ID', '$1');
commit;
SQL
}

ban_state() {
  sql "select banned_until is not null and banned_until > now() from auth.users where id = '$TARGET_ID'"
}

member_status() {
  sql "select status from public.clinic_members where user_id = '$TARGET_ID'"
}

ban_years() {
  sql "select round(extract(epoch from (banned_until - now())) / 31557600, 2) from auth.users where id = '$TARGET_ID'"
}

# ---------------------------------------------------------------------------
# Test 1: Sign-in works before deactivation
# ---------------------------------------------------------------------------
echo "Test 1: Sign-in before deactivation"

SIGNIN_STATUS=$(sign_in)
ACCESS_TOKEN=$(body_field access_token "$WORK_DIR/signin.json")
REFRESH_TOKEN=$(body_field refresh_token "$WORK_DIR/signin.json")

assert_eq "Password grant returns 200" "200" "$SIGNIN_STATUS"
if [ -n "$ACCESS_TOKEN" ] && [ -n "$REFRESH_TOKEN" ]; then
  pass "Password grant issued an access and refresh token"
else
  fail "Sign-in returned no session: $(cat "$WORK_DIR/signin.json")"
  echo "Cannot continue without a valid session." >&2
  exit 1
fi

# ---------------------------------------------------------------------------
# Test 2: Existing access token authorizes /auth/v1/user
# ---------------------------------------------------------------------------
echo "Test 2: Existing access token before deactivation"

USER_STATUS=$(get_user "$ACCESS_TOKEN")
assert_eq "Access token is accepted" "200" "$USER_STATUS"
assert_eq "Access token resolves the user" "$TEST_EMAIL" "$(body_field email "$WORK_DIR/user.json")"

# ---------------------------------------------------------------------------
# Test 3: Deactivation writes the Auth ban atomically
# ---------------------------------------------------------------------------
echo "Test 3: Deactivation writes the Auth ban"

change_status deactivate
assert_eq "Auth identity is banned" "t" "$(ban_state)"
assert_eq "Membership is deactivated" "deactivated" "$(member_status)"

# ---------------------------------------------------------------------------
# Test 4: Membership capability check rejects the deactivated member
# ---------------------------------------------------------------------------
echo "Test 4: Membership capability check after deactivation"

CAPABILITY=$(psql_run <<SQL
select set_config('request.jwt.claims', '{"sub":"$TARGET_ID","role":"authenticated"}', true);
select internal.is_active_clinic_member();
SQL
)
assert_eq "is_active_clinic_member is false" "f" "$(printf '%s' "$CAPABILITY" | tail -1)"

# ---------------------------------------------------------------------------
# Test 5: An already-issued access token is rejected after the ban
# ---------------------------------------------------------------------------
echo "Test 5: Pre-ban access token after deactivation"

BANNED_USER_STATUS=$(get_user "$ACCESS_TOKEN")
assert_eq "Pre-ban access token is rejected" "403" "$BANNED_USER_STATUS"
assert_eq "Rejection reason is the ban" "user_banned" "$(body_field error_code "$WORK_DIR/user.json")"

# ---------------------------------------------------------------------------
# Test 6: New sign-in is blocked by the Auth ban
# ---------------------------------------------------------------------------
echo "Test 6: New sign-in after deactivation"

BANNED_SIGNIN_STATUS=$(sign_in)
assert_eq "Password grant is refused" "400" "$BANNED_SIGNIN_STATUS"
assert_eq "Refusal reason is the ban" "user_banned" "$(body_field error_code "$WORK_DIR/signin.json")"

# ---------------------------------------------------------------------------
# Test 7: Refresh token is blocked by the Auth ban
# ---------------------------------------------------------------------------
echo "Test 7: Refresh token after deactivation"

BANNED_REFRESH_STATUS=$(refresh "$REFRESH_TOKEN")
assert_eq "Refresh grant is refused" "400" "$BANNED_REFRESH_STATUS"
assert_eq "Refusal reason is the ban" "user_banned" "$(body_field error_code "$WORK_DIR/refresh.json")"

# ---------------------------------------------------------------------------
# Test 8: Reactivation clears the ban and restores sign-in
# ---------------------------------------------------------------------------
echo "Test 8: Reactivation clears the Auth ban"

change_status reactivate
assert_eq "Auth ban is cleared" "f" "$(ban_state)"
assert_eq "Membership is active" "active" "$(member_status)"

RESTORED_STATUS=$(sign_in)
assert_eq "Password grant restored" "200" "$RESTORED_STATUS"
if [ -n "$(body_field access_token "$WORK_DIR/signin.json")" ]; then
  pass "Session issued after reactivation"
else
  fail "No session after reactivation: $(cat "$WORK_DIR/signin.json")"
fi

# ---------------------------------------------------------------------------
# Test 9: A shorter existing ban is extended to the protocol duration
# ---------------------------------------------------------------------------
echo "Test 9: Shorter existing ban is extended"

sql "update auth.users set banned_until = now() + interval '2 years' where id = '$TARGET_ID'" > /dev/null
change_status deactivate
EXTENDED_YEARS=$(ban_years)
if node -e "process.exit(Number(process.argv[1]) > 99 ? 0 : 1)" "$EXTENDED_YEARS"; then
  pass "Shorter ban extended to the protocol duration (${EXTENDED_YEARS} years)"
else
  fail "Ban is ${EXTENDED_YEARS} years (expected > 99)"
fi
change_status reactivate

# ---------------------------------------------------------------------------
# Test 10: A longer existing ban is preserved
# ---------------------------------------------------------------------------
echo "Test 10: Longer existing ban is preserved"

sql "update auth.users set banned_until = now() + interval '200 years' where id = '$TARGET_ID'" > /dev/null
change_status deactivate
PRESERVED_YEARS=$(ban_years)
if node -e "process.exit(Number(process.argv[1]) > 199 ? 0 : 1)" "$PRESERVED_YEARS"; then
  pass "Longer ban preserved (${PRESERVED_YEARS} years)"
else
  fail "Ban is ${PRESERVED_YEARS} years (expected > 199)"
fi

change_status reactivate
assert_eq "Ban cleared after the reset" "f" "$(ban_state)"

# ---------------------------------------------------------------------------
# Cleanup
# ---------------------------------------------------------------------------
echo ""
echo "Cleaning up fixtures..."
purge_fixtures

echo ""
echo "=== Results ==="
echo "Passed: $PASS_COUNT"
echo "Failed: $FAIL_COUNT"
echo ""

if [ "$FAIL_COUNT" -gt 0 ]; then
  echo "AUTH BAN COMPATIBILITY TESTS FAILED"
  exit 1
fi

echo "ALL AUTH BAN COMPATIBILITY TESTS PASSED"
