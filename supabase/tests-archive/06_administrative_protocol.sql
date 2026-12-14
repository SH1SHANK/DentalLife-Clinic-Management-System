-- Phase 6.1: Administrative Transaction Protocol Tests
-- Structure: Privileged fixture setup (postgres) → service_role RPC execution
-- (via request.jwt.claims) → Privileged state assertions (postgres)
-- All tests run within a single transaction that rolls back.

begin;
select plan(36);

-- ============================================================================
-- PRIVILEGED FIXTURE SETUP (as postgres user)
-- ============================================================================

insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values
  ('90000000-0000-0000-0000-000000000001'::uuid, 'admin61@test.com', 'x', now()),
  ('90000000-0000-0000-0000-000000000002'::uuid, 'staff61@test.com', 'x', now()),
  ('90000000-0000-0000-0000-000000000003'::uuid, 'target61@test.com', 'x', now()),
  ('90000000-0000-0000-0000-000000000099'::uuid, 'super61@test.com', 'x', now());

insert into public.users (id, full_name) values
  ('90000000-0000-0000-0000-000000000001'::uuid, 'Admin 61'),
  ('90000000-0000-0000-0000-000000000002'::uuid, 'Staff 61'),
  ('90000000-0000-0000-0000-000000000003'::uuid, 'Target 61'),
  ('90000000-0000-0000-0000-000000000099'::uuid, 'Super 61');

insert into public.clinic_members (clinic_id, user_id, role, status) values
  ('00000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', 'admin', 'active'),
  ('00000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000002', 'staff', 'active'),
  ('00000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000003', 'staff', 'active'),
  ('00000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000099', 'super_admin', 'active');

insert into public.access_requests (clinic_id, email, full_name, status)
values ('00000000-0000-0000-0000-000000000001', 'requester61@test.com', 'Requester 61', 'pending');

-- ============================================================================
-- ENABLE service_role RPC EXECUTION via JWT claims
-- ============================================================================
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- Test 1: Verify service_role claims are active
select is(
  (select current_setting('request.jwt.claims', true)::jsonb ->> 'role'),
  'service_role',
  'JWT claims role is service_role'
);

-- ============================================================================
-- Test Group 1: change_clinic_staff authorization (authenticated RPC)
-- ============================================================================

-- Test 2: Staff cannot call change_clinic_staff
select set_config('request.jwt.claims', '{"sub":"90000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok(
  $$select public.change_clinic_staff('90000000-0000-0000-0000-000000000003'::uuid, 'deactivate')$$,
  'PT403',
  'Active clinic authorization required.',
  'Staff cannot call change_clinic_staff'
);

-- Test 3: Admin cannot modify themselves
select set_config('request.jwt.claims', '{"sub":"90000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok(
  $$select public.change_clinic_staff('90000000-0000-0000-0000-000000000001'::uuid, 'deactivate')$$,
  'PT400',
  'You cannot modify your own role or account status.',
  'Admin cannot modify themselves'
);

-- Test 4: Cannot deactivate super_admin
select throws_ok(
  $$select public.change_clinic_staff('90000000-0000-0000-0000-000000000099'::uuid, 'deactivate')$$,
  'PT400',
  'The Super Admin account cannot be modified or deactivated.',
  'Cannot deactivate super_admin'
);

-- Test 5: Admin can deactivate staff
select set_config('request.jwt.claims', '{"sub":"90000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok(
  $$select public.change_clinic_staff('90000000-0000-0000-0000-000000000003'::uuid, 'deactivate')$$,
  'Admin can deactivate staff'
);

-- Test 6: Staff status is deactivated
select results_eq(
  $$select status from public.clinic_members where user_id = '90000000-0000-0000-0000-000000000003'$$,
  $$select 'deactivated'::text$$,
  'Staff status is deactivated'
);

-- Test 7: Auth account is banned after deactivation
select results_eq(
  $$select banned_until > now() from auth.users where id = '90000000-0000-0000-0000-000000000003'$$,
  $$select true$$,
  'Auth account is banned after deactivation'
);

-- Test 8: Admin can reactivate staff
select lives_ok(
  $$select public.change_clinic_staff('90000000-0000-0000-0000-000000000003'::uuid, 'reactivate')$$,
  'Admin can reactivate staff'
);

-- Test 9: Staff status is active after reactivation
select results_eq(
  $$select status from public.clinic_members where user_id = '90000000-0000-0000-0000-000000000003'$$,
  $$select 'active'::text$$,
  'Staff status is active after reactivation'
);

-- Test 10: Auth ban is removed after reactivation
select results_eq(
  $$select banned_until is null from auth.users where id = '90000000-0000-0000-0000-000000000003'$$,
  $$select true$$,
  'Auth ban is removed after reactivation'
);

-- Test 11: Admin cannot promote staff to admin (requires super_admin)
select set_config('request.jwt.claims', '{"sub":"90000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok(
  $$select public.change_clinic_staff('90000000-0000-0000-0000-000000000003'::uuid, 'promote_to_admin')$$,
  'PT403',
  'Super Admin access required',
  'Admin cannot promote staff to admin'
);

-- Test 12: Super admin can promote staff
select set_config('request.jwt.claims', '{"sub":"90000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
select lives_ok(
  $$select public.change_clinic_staff('90000000-0000-0000-0000-000000000003'::uuid, 'promote_to_admin')$$,
  'Super admin can promote staff'
);

-- Test 13: Staff promoted to admin
select results_eq(
  $$select role from public.clinic_members where user_id = '90000000-0000-0000-0000-000000000003'$$,
  $$select 'admin'::text$$,
  'Staff promoted to admin'
);

-- ============================================================================
-- Test Group 2: Provisioning workflow
-- ============================================================================

-- Test 14: admin_prepare_staff creates reservation
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok(
  $$select public.admin_prepare_staff('90000000-0000-0000-0000-000000000001'::uuid, null, 'new61@test.com', 'New Staff', null)$$,
  'Admin can prepare staff provisioning'
);

-- Test 15: admin_prepare_staff is idempotent (same parameters return same reservation)
select lives_ok(
  $$select public.admin_prepare_staff('90000000-0000-0000-0000-000000000001'::uuid, null, 'new61@test.com', 'New Staff', null)$$,
  'Duplicate prepare is idempotent (no error, same reservation)'
);

-- Test 16: Exactly one reservation exists after duplicate prepare
select results_eq(
  $$select count(*) from internal.staff_provisioning where email = 'new61@test.com'$$,
  $$select 1::bigint$$,
  'Duplicate prepare created exactly one reservation'
);

-- Test 17: reject_clinic_access_request rejects and cleans reservation
select set_config('request.jwt.claims', '{"sub":"90000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok(
  $$select public.reject_clinic_access_request((select id from public.access_requests where email = 'requester61@test.com'), 'Test rejection')$$,
  'Admin can reject access request'
);

-- Test 18: Access request status is rejected
select results_eq(
  $$select status from public.access_requests where email = 'requester61@test.com'$$,
  $$select 'rejected'::text$$,
  'Access request status is rejected'
);

-- Test 19: Rejection is idempotent
select lives_ok(
  $$select public.reject_clinic_access_request((select id from public.access_requests where email = 'requester61@test.com'), 'Duplicate rejection')$$,
  'Rejection is idempotent'
);

-- ============================================================================
-- Test Group 3: Full provisioning flow
-- ============================================================================

-- Setup new access request
insert into public.access_requests (clinic_id, email, full_name, status)
values ('00000000-0000-0000-0000-000000000001', 'request2_61@test.com', 'Request 2', 'pending');

-- Test 20: admin_prepare_staff for access request
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok(
  $$select public.admin_prepare_staff('90000000-0000-0000-0000-000000000001'::uuid, (select id from public.access_requests where email = 'request2_61@test.com'))$$,
  'Admin can prepare staff for access request'
);

-- Test 21: Reservation created
select results_eq(
  $$select count(*) from internal.staff_provisioning where email = 'request2_61@test.com'$$,
  $$select 1::bigint$$,
  'Reservation created for access request'
);

-- Setup Auth user for the request (simulates invitation completing)
insert into auth.users (id, email, encrypted_password, email_confirmed_at, invited_at)
values ('90000000-0000-0000-0000-000000000010'::uuid, 'request2_61@test.com', 'x', now(), now());

-- Test 22: admin_finish_staff completes provisioning
select lives_ok(
  $$select public.admin_finish_staff('90000000-0000-0000-0000-000000000001'::uuid, (select id from internal.staff_provisioning where email = 'request2_61@test.com'), '90000000-0000-0000-0000-000000000010'::uuid)$$,
  'Admin can finish staff provisioning'
);

-- Test 23: Access request marked as approved
select results_eq(
  $$select status from public.access_requests where email = 'request2_61@test.com'$$,
  $$select 'approved'::text$$,
  'Access request marked as approved'
);

-- Test 24: Clinic membership created
select results_eq(
  $$select count(*) from public.clinic_members where user_id = '90000000-0000-0000-0000-000000000010'$$,
  $$select 1::bigint$$,
  'Clinic membership created'
);

-- Test 25: Reservation marked as completed
select results_eq(
  $$select completed_user_id is not null from internal.staff_provisioning where email = 'request2_61@test.com'$$,
  $$select true$$,
  'Reservation marked as completed'
);

-- Test 26: admin_finish_staff is idempotent (same claim, same user, active membership)
select lives_ok(
  $$select public.admin_finish_staff('90000000-0000-0000-0000-000000000001'::uuid, (select id from internal.staff_provisioning where email = 'request2_61@test.com'), '90000000-0000-0000-0000-000000000010'::uuid)$$,
  'Finish is idempotent for completed reservation with active membership'
);

-- Test 27: Idempotent finish does not create duplicate membership
select results_eq(
  $$select count(*) from public.clinic_members where user_id = '90000000-0000-0000-0000-000000000010'$$,
  $$select 1::bigint$$,
  'Idempotent finish created no duplicate membership'
);

-- ============================================================================
-- Test Group 4: Edge cases
-- ============================================================================

-- Setup deactivated user
insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values ('90000000-0000-0000-0000-000000000020'::uuid, 'deactivated61@test.com', 'x', now());
insert into public.users (id, full_name) values ('90000000-0000-0000-0000-000000000020'::uuid, 'Deactivated 61');
insert into public.clinic_members (clinic_id, user_id, role, status)
values ('00000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000020', 'staff', 'deactivated');

-- Test 28: Cannot provision deactivated user
select throws_ok(
  $$select public.admin_prepare_staff('90000000-0000-0000-0000-000000000001'::uuid, null, 'deactivated61@test.com', 'Deactivated 61', null)$$,
  'PT409',
  'The existing account is deactivated or banned. Review its status first.',
  'Cannot provision deactivated user'
);

-- Setup banned user
insert into auth.users (id, email, encrypted_password, email_confirmed_at, banned_until)
values ('90000000-0000-0000-0000-000000000021'::uuid, 'banned61@test.com', 'x', now(), now() + interval '1 year');
insert into public.users (id, full_name) values ('90000000-0000-0000-0000-000000000021'::uuid, 'Banned 61');
insert into public.clinic_members (clinic_id, user_id, role, status)
values ('00000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000021', 'staff', 'active');

-- Test 29: Cannot provision banned user
select throws_ok(
  $$select public.admin_prepare_staff('90000000-0000-0000-0000-000000000001'::uuid, null, 'banned61@test.com', 'Banned 61', null)$$,
  'PT409',
  'The existing account is deactivated or banned. Review its status first.',
  'Cannot provision banned user'
);

-- Test 30: Super admin can deactivate admin
select set_config('request.jwt.claims', '{"sub":"90000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
select lives_ok(
  $$select public.change_clinic_staff('90000000-0000-0000-0000-000000000003'::uuid, 'deactivate')$$,
  'Super admin can deactivate admin'
);

-- Test 31: Admin deactivated by super_admin
select results_eq(
  $$select status from public.clinic_members where user_id = '90000000-0000-0000-0000-000000000003'$$,
  $$select 'deactivated'::text$$,
  'Admin deactivated by super_admin'
);

-- Test 32: Invalid action rejected
select set_config('request.jwt.claims', '{"sub":"90000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok(
  $$select public.change_clinic_staff('90000000-0000-0000-0000-000000000003'::uuid, 'invalid_action')$$,
  'PT400',
  'Valid action and user ID are required.',
  'Invalid action rejected'
);

-- ============================================================================
-- Test Group 5: complete_my_account_setup (authenticated RPC)
-- ============================================================================

-- Setup user for account setup
insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values ('90000000-0000-0000-0000-000000000030'::uuid, 'setup61@test.com', 'x', now());
insert into public.users (id, full_name) values ('90000000-0000-0000-0000-000000000030'::uuid, 'Setup 61');
insert into public.clinic_members (clinic_id, user_id, role, status)
values ('00000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000030', 'staff', 'active');

-- Test 33: complete_my_account_setup works
select set_config('request.jwt.claims', '{"sub":"90000000-0000-0000-0000-000000000030","role":"authenticated"}', true);
select lives_ok(
  $$select public.complete_my_account_setup('Setup User', '1234567890', 'Dentist')$$,
  'complete_my_account_setup works'
);

-- Test 34: Profile updated by complete_my_account_setup
select results_eq(
  $$select full_name, phone, designation from public.users where id = '90000000-0000-0000-0000-000000000030'$$,
  $$select 'Setup User'::text, '1234567890'::text, 'Dentist'::text$$,
  'Profile updated by complete_my_account_setup'
);

-- ============================================================================
-- Test Group 6: Audit integrity for repeated status changes
-- ============================================================================

-- Test 35: Repeating an already-applied deactivation is idempotent
select set_config('request.jwt.claims', '{"sub":"90000000-0000-0000-0000-000000000099","role":"authenticated"}', true);
select lives_ok(
  $$select public.change_clinic_staff('90000000-0000-0000-0000-000000000003'::uuid, 'deactivate')$$,
  'Repeated deactivation is idempotent'
);

-- Test 36: A no-op status call must not fabricate an audit transition
select results_eq(
  $$select count(*) from internal.audit_logs
    where entity_id = '90000000-0000-0000-0000-000000000003'
      and action in ('staff_deactivated', 'staff_reactivated')
      and metadata->>'from' = metadata->>'to'$$,
  $$select 0::bigint$$,
  'No audit entry records a no-op status transition'
);

-- ============================================================================
-- ROLLBACK (no manual cleanup needed — transaction rollback handles it)
-- ============================================================================

select * from finish();
rollback;
