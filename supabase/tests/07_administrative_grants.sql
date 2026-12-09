-- Phase 6.1: Administrative RPC Grant Enforcement Tests
-- Verifies that anon and authenticated roles cannot execute administrative RPCs.
-- These tests verify the SQL grants, not the internal assert_service_role() check.

begin;
select plan(10);

-- ============================================================================
-- Setup: Create a valid actor/target pair (as postgres)
-- ============================================================================

insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values
  ('a0000000-0000-0000-0000-000000000001'::uuid, 'grants_admin@test.com', 'x', now()),
  ('a0000000-0000-0000-0000-000000000002'::uuid, 'grants_target@test.com', 'x', now());

insert into public.users (id, full_name) values
  ('a0000000-0000-0000-0000-000000000001'::uuid, 'Grants Admin'),
  ('a0000000-0000-0000-0000-000000000002'::uuid, 'Grants Target');

insert into public.clinic_members (clinic_id, user_id, role, status) values
  ('00000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'admin', 'active'),
  ('00000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'staff', 'active');

insert into public.access_requests (clinic_id, email, full_name, status)
values ('00000000-0000-0000-0000-000000000001', 'grants_req@test.com', 'Grants Requester', 'pending');

-- ============================================================================
-- Test 1: anon cannot execute admin_change_staff
-- ============================================================================
set local role anon;
select throws_ok(
  $$select public.admin_change_staff('a0000000-0000-0000-0000-000000000001'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid, 'deactivate')$$,
  '42501',
  null,
  'anon cannot execute admin_change_staff'
);

-- Test 2: anon cannot execute admin_prepare_staff
select throws_ok(
  $$select public.admin_prepare_staff('a0000000-0000-0000-0000-000000000001'::uuid, null, 'anon61@test.com', 'Anon Staff', null)$$,
  '42501',
  null,
  'anon cannot execute admin_prepare_staff'
);

-- Test 3: anon cannot execute admin_finish_staff
select throws_ok(
  $$select public.admin_finish_staff('a0000000-0000-0000-0000-000000000001'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid)$$,
  '42501',
  null,
  'anon cannot execute admin_finish_staff'
);

-- Test 4: anon cannot execute admin_reject_access_request
select throws_ok(
  $$select public.admin_reject_access_request('a0000000-0000-0000-0000-000000000001'::uuid, (select id from public.access_requests where email = 'grants_req@test.com'), 'reason')$$,
  '42501',
  null,
  'anon cannot execute admin_reject_access_request'
);

-- Test 5: anon cannot execute complete_account_setup_tx
select throws_ok(
  $$select public.complete_account_setup_tx('a0000000-0000-0000-0000-000000000001'::uuid, 'Name', 'Phone', 'Designation')$$,
  '42501',
  null,
  'anon cannot execute complete_account_setup_tx'
);

-- ============================================================================
-- Test 6-10: authenticated cannot execute administrative RPCs
-- ============================================================================
set local role authenticated;

select throws_ok(
  $$select public.admin_change_staff('a0000000-0000-0000-0000-000000000001'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid, 'deactivate')$$,
  '42501',
  null,
  'authenticated cannot execute admin_change_staff'
);

select throws_ok(
  $$select public.admin_prepare_staff('a0000000-0000-0000-0000-000000000001'::uuid, null, 'auth61@test.com', 'Auth Staff', null)$$,
  '42501',
  null,
  'authenticated cannot execute admin_prepare_staff'
);

select throws_ok(
  $$select public.admin_finish_staff('a0000000-0000-0000-0000-000000000001'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid)$$,
  '42501',
  null,
  'authenticated cannot execute admin_finish_staff'
);

select throws_ok(
  $$select public.admin_reject_access_request('a0000000-0000-0000-0000-000000000001'::uuid, (select id from public.access_requests where email = 'grants_req@test.com'), 'reason')$$,
  '42501',
  null,
  'authenticated cannot execute admin_reject_access_request'
);

select throws_ok(
  $$select public.complete_account_setup_tx('a0000000-0000-0000-0000-000000000001'::uuid, 'Name', 'Phone', 'Designation')$$,
  '42501',
  null,
  'authenticated cannot execute complete_account_setup_tx'
);

select * from finish();
rollback;
