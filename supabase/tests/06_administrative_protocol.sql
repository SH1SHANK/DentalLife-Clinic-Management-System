begin;
select plan(47);

-- Phase 6.1: Administrative Transaction Protocol Tests
-- Tests the new RPCs: admin_change_staff, admin_prepare_staff, admin_finish_staff, admin_reject_access_request

-- Setup: Create test users and access request (as postgres user)
insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values
  ('90000000-0000-0000-0000-000000000001'::uuid, 'admin61@test.com', 'x', now()),
  ('90000000-0000-0000-0000-000000000002'::uuid, 'staff61@test.com', 'x', now()),
  ('90000000-0000-0000-0000-000000000003'::uuid, 'target61@test.com', 'x', now()),
  ('90000000-0000-0000-0000-000000000004'::uuid, 'requester61@test.com', 'x', now());

insert into public.users (id, full_name) values
  ('90000000-0000-0000-0000-000000000001'::uuid, 'Admin 61'),
  ('90000000-0000-0000-0000-000000000002'::uuid, 'Staff 61'),
  ('90000000-0000-0000-0000-000000000003'::uuid, 'Target 61');

insert into public.clinic_members (clinic_id, user_id, role, status) values
  ('00000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', 'admin', 'active'),
  ('00000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000002', 'staff', 'active'),
  ('00000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000003', 'staff', 'active');

insert into public.access_requests (clinic_id, email, full_name, status)
values ('00000000-0000-0000-0000-000000000001', 'requester61@test.com', 'Requester 61', 'pending');

-- Switch to service_role for testing administrative RPCs
set role service_role;

-- Test 1: admin_change_staff requires admin role
select throws_ok(
  $$select public.admin_change_staff('90000000-0000-0000-0000-000000000002'::uuid, '90000000-0000-0000-0000-000000000003'::uuid, 'deactivate')$$,
  'PT403',
  'Active clinic authorization required.',
  'Staff cannot call admin_change_staff'
);

-- Test 2: admin_change_staff prevents self-modification
select throws_ok(
  $$select public.admin_change_staff('90000000-0000-0000-0000-000000000001'::uuid, '90000000-0000-0000-0000-000000000001'::uuid, 'deactivate')$$,
  'PT400',
  'You cannot modify your own role or account status.',
  'Admin cannot modify themselves'
);

-- Test 3: admin_change_staff prevents super_admin modification
reset role;
insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values ('90000000-0000-0000-0000-000000000099'::uuid, 'super61@test.com', 'x', now());
insert into public.users (id, full_name) values ('90000000-0000-0000-0000-000000000099'::uuid, 'Super 61');
insert into public.clinic_members (clinic_id, user_id, role, status)
values ('00000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000099', 'super_admin', 'active');
set role service_role;

select throws_ok(
  $$select public.admin_change_staff('90000000-0000-0000-0000-000000000001'::uuid, '90000000-0000-0000-0000-000000000099'::uuid, 'deactivate')$$,
  'PT400',
  'The Super Admin account cannot be modified or deactivated.',
  'Cannot deactivate super_admin'
);

-- Test 4: admin_change_staff deactivates staff and bans Auth
select lives_ok(
  $$select public.admin_change_staff('90000000-0000-0000-0000-000000000001'::uuid, '90000000-0000-0000-0000-000000000003'::uuid, 'deactivate')$$,
  'Admin can deactivate staff'
);

select results_eq(
  $$select status from public.clinic_members where user_id = '90000000-0000-0000-0000-000000000003'$$,
  $$select 'deactivated'::text$$,
  'Staff status is deactivated'
);

reset role;
select results_eq(
  $$select banned_until > now() from auth.users where id = '90000000-0000-0000-0000-000000000003'$$,
  $$select true$$,
  'Auth account is banned after deactivation'
);
set role service_role;

-- Test 5: admin_change_staff reactivates staff and unbans Auth
select lives_ok(
  $$select public.admin_change_staff('90000000-0000-0000-0000-000000000001'::uuid, '90000000-0000-0000-0000-000000000003'::uuid, 'reactivate')$$,
  'Admin can reactivate staff'
);

select results_eq(
  $$select status from public.clinic_members where user_id = '90000000-0000-0000-0000-000000000003'$$,
  $$select 'active'::text$$,
  'Staff status is active after reactivation'
);

reset role;
select results_eq(
  $$select banned_until is null from auth.users where id = '90000000-0000-0000-0000-000000000003'$$,
  $$select true$$,
  'Auth ban is removed after reactivation'
);
set role service_role;

-- Test 6: admin_change_staff role changes require super_admin
select throws_ok(
  $$select public.admin_change_staff('90000000-0000-0000-0000-000000000001'::uuid, '90000000-0000-0000-0000-000000000003'::uuid, 'promote_to_admin')$$,
  'PT403',
  'Super Admin access required',
  'Admin cannot promote staff to admin'
);

-- Test 7: super_admin can promote staff to admin
select lives_ok(
  $$select public.admin_change_staff('90000000-0000-0000-0000-000000000099'::uuid, '90000000-0000-0000-0000-000000000003'::uuid, 'promote_to_admin')$$,
  'Super admin can promote staff'
);

select results_eq(
  $$select role from public.clinic_members where user_id = '90000000-0000-0000-0000-000000000003'$$,
  $$select 'admin'::text$$,
  'Staff promoted to admin'
);

-- Test 8: admin_prepare_staff creates reservation
select lives_ok(
  $$select public.admin_prepare_staff('90000000-0000-0000-0000-000000000001'::uuid, null, 'new61@test.com', 'New Staff', null)$$,
  'Admin can prepare staff provisioning'
);

reset role;
select results_eq(
  $$select count(*) from internal.staff_provisioning where email = 'new61@test.com'$$,
  $$select 1::bigint$$,
  'Provisioning reservation created'
);
set role service_role;

-- Test 9: admin_prepare_staff prevents duplicate reservation
select throws_ok(
  $$select public.admin_prepare_staff('90000000-0000-0000-0000-000000000001'::uuid, null, 'new61@test.com', 'New Staff', null)$$,
  'PT409',
  null,
  'Cannot create duplicate reservation for existing user'
);

-- Test 10: admin_reject_access_request rejects and cleans reservation
select lives_ok(
  $$select public.admin_reject_access_request('90000000-0000-0000-0000-000000000001'::uuid, (select id from public.access_requests where email = 'requester61@test.com'), 'Test rejection')$$,
  'Admin can reject access request'
);

select results_eq(
  $$select status from public.access_requests where email = 'requester61@test.com'$$,
  $$select 'rejected'::text$$,
  'Access request status is rejected'
);

-- Test 11: admin_reject_access_request is idempotent
select lives_ok(
  $$select public.admin_reject_access_request('90000000-0000-0000-0000-000000000001'::uuid, (select id from public.access_requests where email = 'requester61@test.com'), 'Duplicate rejection')$$,
  'Rejection is idempotent'
);

-- Test 12: admin_prepare_staff for access request
insert into public.access_requests (clinic_id, email, full_name, status)
values ('00000000-0000-0000-0000-000000000001', 'request2_61@test.com', 'Request 2', 'pending');

select lives_ok(
  $$select public.admin_prepare_staff('90000000-0000-0000-0000-000000000001'::uuid, (select id from public.access_requests where email = 'request2_61@test.com'))$$,
  'Admin can prepare staff for access request'
);

reset role;
select results_eq(
  $$select count(*) from internal.staff_provisioning where email = 'request2_61@test.com'$$,
  $$select 1::bigint$$,
  'Reservation created for access request'
);
set role service_role;

-- Test 13: admin_finish_staff completes provisioning
reset role;
insert into auth.users (id, email, encrypted_password, email_confirmed_at, invited_at)
values ('90000000-0000-0000-0000-000000000010'::uuid, 'request2_61@test.com', 'x', now(), now());
-- Store claim ID in a temporary location accessible by service_role
create temp table test_claim_ids as select id, email from internal.staff_provisioning where email = 'request2_61@test.com';
grant select on test_claim_ids to service_role;
set role service_role;

select lives_ok(
  $$select public.admin_finish_staff('90000000-0000-0000-0000-000000000001'::uuid, (select id from test_claim_ids where email = 'request2_61@test.com'), '90000000-0000-0000-0000-000000000010'::uuid)$$,
  'Admin can finish staff provisioning'
);

select results_eq(
  $$select status from public.access_requests where email = 'request2_61@test.com'$$,
  $$select 'approved'::text$$,
  'Access request marked as approved'
);

select results_eq(
  $$select count(*) from public.clinic_members where user_id = '90000000-0000-0000-0000-000000000010'$$,
  $$select 1::bigint$$,
  'Clinic membership created'
);

reset role;
select results_eq(
  $$select completed_user_id is not null from internal.staff_provisioning where email = 'request2_61@test.com'$$,
  $$select true$$,
  'Reservation marked as completed'
);
set role service_role;

-- Test 14: admin_finish_staff is idempotent
select lives_ok(
  $$select public.admin_finish_staff('90000000-0000-0000-0000-000000000001'::uuid, (select id from test_claim_ids where email = 'request2_61@test.com'), '90000000-0000-0000-0000-000000000010'::uuid)$$,
  'Finish is idempotent for completed reservation'
);

-- Test 15: admin_finish_staff rejects duplicate approval
select throws_ok(
  $$select public.admin_finish_staff('90000000-0000-0000-0000-000000000001'::uuid, (select id from test_claim_ids where email = 'request2_61@test.com'), '90000000-0000-0000-0000-000000000010'::uuid)$$,
  'PT409',
  'This access request has already been approved.',
  'Cannot approve already-approved request'
);

-- Test 16: admin_prepare_staff prevents provisioning deactivated user
-- Setup as postgres
reset role;
insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values ('90000000-0000-0000-0000-000000000020'::uuid, 'deactivated61@test.com', 'x', now());
insert into public.users (id, full_name) values ('90000000-0000-0000-0000-000000000020'::uuid, 'Deactivated 61');
insert into public.clinic_members (clinic_id, user_id, role, status)
values ('00000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000020', 'staff', 'deactivated');
set role service_role;

select throws_ok(
  $$select public.admin_prepare_staff('90000000-0000-0000-0000-000000000001'::uuid, null, 'deactivated61@test.com', 'Deactivated 61', null)$$,
  'PT409',
  'The existing account is deactivated or banned. Review its status first.',
  'Cannot provision deactivated user'
);

-- Test 17: admin_prepare_staff prevents provisioning banned user
-- Setup as postgres
reset role;
insert into auth.users (id, email, encrypted_password, email_confirmed_at, banned_until)
values ('90000000-0000-0000-0000-000000000021'::uuid, 'banned61@test.com', 'x', now(), now() + interval '1 year');
insert into public.users (id, full_name) values ('90000000-0000-0000-0000-000000000021'::uuid, 'Banned 61');
insert into public.clinic_members (clinic_id, user_id, role, status)
values ('00000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000021', 'staff', 'active');
set role service_role;

select throws_ok(
  $$select public.admin_prepare_staff('90000000-0000-0000-0000-000000000001'::uuid, null, 'banned61@test.com', 'Banned 61', null)$$,
  'PT409',
  'The existing account is deactivated or banned. Review its status first.',
  'Cannot provision banned user'
);

-- Test 18: admin_change_staff only allows super_admin to deactivate admin
select lives_ok(
  $$select public.admin_change_staff('90000000-0000-0000-0000-000000000099'::uuid, '90000000-0000-0000-0000-000000000003'::uuid, 'deactivate')$$,
  'Super admin can deactivate admin'
);

select results_eq(
  $$select status from public.clinic_members where user_id = '90000000-0000-0000-0000-000000000003'$$,
  $$select 'deactivated'::text$$,
  'Admin deactivated by super_admin'
);

-- Test 19: admin_change_staff validates action parameter
select throws_ok(
  $$select public.admin_change_staff('90000000-0000-0000-0000-000000000001'::uuid, '90000000-0000-0000-0000-000000000003'::uuid, 'invalid_action')$$,
  'PT400',
  'Valid action and user ID are required.',
  'Invalid action rejected'
);

-- Test 20: complete_account_setup_tx works with new protocol
-- Setup as postgres
reset role;
insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values ('90000000-0000-0000-0000-000000000030'::uuid, 'setup61@test.com', 'x', now());
insert into public.users (id, full_name) values ('90000000-0000-0000-0000-000000000030'::uuid, 'Setup 61');
insert into public.clinic_members (clinic_id, user_id, role, status)
values ('00000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000030', 'staff', 'active');
set role service_role;

select lives_ok(
  $$select public.complete_account_setup_tx('90000000-0000-0000-0000-000000000030'::uuid, 'Setup User', '1234567890', 'Dentist')$$,
  'complete_account_setup_tx works'
);

select results_eq(
  $$select full_name, phone, designation from public.users where id = '90000000-0000-0000-0000-000000000030'$$,
  $$select 'Setup User'::text, '1234567890'::text, 'Dentist'::text$$,
  'Profile updated by complete_account_setup_tx'
);

-- Cleanup as postgres
reset role;
delete from public.clinic_members where user_id in ('90000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000003', '90000000-0000-0000-0000-000000000004', '90000000-0000-0000-0000-000000000010', '90000000-0000-0000-0000-000000000020', '90000000-0000-0000-0000-000000000021', '90000000-0000-0000-0000-000000000030', '90000000-0000-0000-0000-000000000099');
delete from public.users where id in ('90000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000003', '90000000-0000-0000-0000-000000000010', '90000000-0000-0000-0000-000000000020', '90000000-0000-0000-0000-000000000021', '90000000-0000-0000-0000-000000000030', '90000000-0000-0000-0000-000000000099');
delete from auth.users where id in ('90000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000003', '90000000-0000-0000-0000-000000000004', '90000000-0000-0000-0000-000000000010', '90000000-0000-0000-0000-000000000020', '90000000-0000-0000-0000-000000000021', '90000000-0000-0000-0000-000000000030', '90000000-0000-0000-0000-000000000099');
delete from public.access_requests where email in ('requester61@test.com', 'request2_61@test.com');
delete from internal.staff_provisioning where email in ('new61@test.com', 'request2_61@test.com');

select * from finish();
rollback;
