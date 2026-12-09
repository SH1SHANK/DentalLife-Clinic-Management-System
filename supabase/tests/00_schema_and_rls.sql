-- DentalLife Phase 1.1: pgTAP Integrity & Authorization Test Suite
-- Run with: supabase test db (requires local Docker + Supabase stack)

begin;
select plan(46);

-- 1. Core tables exist
select has_table('public', 'patients', 'patients table exists');
select has_table('public', 'appointments', 'appointments table exists');
select has_table('public', 'visits', 'visits table exists');
select has_table('public', 'treatments', 'treatments table exists');
select has_table('public', 'patient_files', 'patient_files table exists');

-- 2. Duplicate OP number rejected
insert into public.patients (id, op_number, full_name)
values ('11111111-1111-1111-1111-111111111111', 'OP-TEST-01', 'Test Patient One');

select throws_ok(
  $$insert into public.patients (op_number, full_name) values ('OP-TEST-01', 'Duplicate OP')$$,
  '23505',
  null,
  'Duplicate OP number is rejected'
);

-- 3. Blank patient name rejected
select throws_ok(
  $$insert into public.patients (op_number, full_name) values ('OP-TEST-02', '   ')$$,
  '23514',
  null,
  'Blank patient name is rejected'
);

-- 4. Invalid appointment interval rejected
select throws_ok(
  $$insert into public.appointments (patient_id, start_at, end_at)
    values ('11111111-1111-1111-1111-111111111111', '2099-01-15 10:00+05:30', '2099-01-15 09:30+05:30')$$,
  '23514',
  null,
  'Appointment with end_at <= start_at is rejected'
);

-- 5. Overlapping scheduled appointments rejected; adjacent accepted
insert into public.appointments (id, patient_id, start_at, end_at, status)
values ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '2099-01-15 10:00+05:30', '2099-01-15 10:30+05:30', 'scheduled');

select is(
  (select count(*)::int from internal.google_calendar_sync_jobs where appointment_id = '22222222-2222-2222-2222-222222222222'),
  1,
  'Creating an appointment queues one Google Calendar sync job'
);

update public.appointments
set end_at = '2099-01-15 10:20+05:30'
where id = '22222222-2222-2222-2222-222222222222';

select is(
  (select count(*)::int from internal.google_calendar_sync_jobs where appointment_id = '22222222-2222-2222-2222-222222222222'),
  2,
  'Rescheduling an appointment creates a new durable sync revision'
);

select throws_ok(
  $$insert into public.appointments (patient_id, start_at, end_at, status)
    values ('11111111-1111-1111-1111-111111111111', '2099-01-15 10:15+05:30', '2099-01-15 10:45+05:30', 'scheduled')$$,
  '23P01',
  null,
  'Overlapping scheduled appointment is rejected'
);

select lives_ok(
  $$insert into public.appointments (patient_id, start_at, end_at, status)
    values ('11111111-1111-1111-1111-111111111111', '2099-01-15 10:30+05:30', '2099-01-15 11:00+05:30', 'scheduled')$$,
  'Adjacent appointment [10:30, 11:00) is accepted'
);

-- 6. Cancelled appointment does not block slot
insert into public.appointments (patient_id, start_at, end_at, status)
values ('11111111-1111-1111-1111-111111111111', '2099-01-15 11:00+05:30', '2099-01-15 11:30+05:30', 'cancelled');

update public.appointments set status = 'cancelled'
where id = '22222222-2222-2222-2222-222222222222';

select is(
  (select operation from internal.google_calendar_sync_jobs where appointment_id = '22222222-2222-2222-2222-222222222222' order by revision desc limit 1),
  'cancel',
  'Cancelling an appointment queues Google event cancellation'
);

select lives_ok(
  $$insert into public.appointments (patient_id, start_at, end_at, status)
    values ('11111111-1111-1111-1111-111111111111', '2099-01-15 11:00+05:30', '2099-01-15 11:30+05:30', 'scheduled')$$,
  'Cancelled appointment does not block new scheduled booking'
);

-- 7. Cross-patient appointment-to-visit and file-to-visit rejected
insert into public.patients (id, op_number, full_name)
values ('33333333-3333-3333-3333-333333333333', 'OP-TEST-03', 'Test Patient Two');

select throws_ok(
  $$insert into public.visits (patient_id, appointment_id)
    values ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222')$$,
  '23503',
  null,
  'Cross-patient appointment-to-visit association is rejected'
);

insert into public.visits (id, patient_id)
values ('44444444-4444-4444-4444-444444444444', '11111111-1111-1111-1111-111111111111');

select throws_ok(
  $$insert into public.patient_files (patient_id, visit_id, category, original_file_name, storage_path, mime_type, file_size)
    values ('33333333-3333-3333-3333-333333333333', '44444444-4444-4444-4444-444444444444', 'xray', 'x.png', '33333333-3333-3333-3333-333333333333/55555555-5555-5555-5555-555555555555.png', 'image/png', 1024)$$,
  '23503',
  null,
  'Cross-patient file-to-visit association is rejected'
);

-- 8. Multiple treatments of same category accepted
select lives_ok(
  $$insert into public.treatments (patient_id, treatment_type, description)
    values
      ('11111111-1111-1111-1111-111111111111', 'RCT', 'Tooth #16'),
      ('11111111-1111-1111-1111-111111111111', 'RCT', 'Tooth #26')$$,
  'Multiple treatments of the same category are accepted'
);

insert into public.appointments (id, patient_id, start_at, end_at, status)
values ('66666666-6666-6666-6666-666666666666', '11111111-1111-1111-1111-111111111111', '2099-01-15 12:00+05:30', '2099-01-15 12:30+05:30', 'scheduled');
update public.patients set email = 'synthetic@example.test'
where id = '11111111-1111-1111-1111-111111111111';

select is(
  (select count(*)::int from internal.google_calendar_sync_jobs where appointment_id = '66666666-6666-6666-6666-666666666666'),
  2,
  'Patient email changes enqueue updates for pending appointment invitations'
);

-- 9. RLS: unapproved authenticated user denied
set local role authenticated;
set local request.jwt.claims to '{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated","app_metadata":{}}';

select is(
  (select count(*)::int from public.patients),
  0,
  'Unapproved authenticated user sees 0 rows in patients'
);

select throws_ok(
  $$select * from internal.google_calendar_connections$$,
  '42501',
  null,
  'Authenticated users cannot read encrypted Google tokens'
);

select throws_ok(
  $$select * from internal.google_calendar_sync_jobs$$,
  '42501',
  null,
  'Authenticated users cannot read internal synchronization jobs'
);

-- 10. Hierarchical RBAC, clinic_members as authoritative source, & Super Admin invariants
reset role;
insert into auth.users (id, email, email_confirmed_at)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'cloud.dentallife@gmail.com', now()),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'clinic.admin@example.test', now()),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'staff.active@example.test', now()),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'staff.inactive@example.test', now())
on conflict (id) do nothing;

insert into public.users (id, full_name)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Super Admin'),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Clinic Admin'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Active Staff'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Inactive Staff');

select set_config('dentallife.allow_super_admin_transfer', 'on', true);
insert into public.clinic_members (clinic_id, user_id, role, status)
values
  ('00000000-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'super_admin', 'active'),
  ('00000000-0000-0000-0000-000000000001', 'dddddddd-dddd-dddd-dddd-dddddddddddd', 'admin', 'active'),
  ('00000000-0000-0000-0000-000000000001', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'staff', 'active'),
  ('00000000-0000-0000-0000-000000000001', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'staff', 'deactivated');
select set_config('dentallife.allow_super_admin_transfer', 'off', true);

insert into public.access_requests (full_name, email, designation, status)
values ('Pending User', 'pending@example.test', 'Receptionist', 'pending');

select throws_ok(
  $$insert into public.clinic_members (clinic_id, user_id, role, status)
    values ('00000000-0000-0000-0000-000000000001', '99999999-9999-9999-9999-999999999999', 'super_admin', 'active')$$,
  'P0001',
  null,
  'Second active super_admin cannot be inserted directly'
);

select throws_ok(
  $$update public.clinic_members set status = 'deactivated'
    where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'$$,
  'P0001',
  null,
  'Active Super Admin cannot be deactivated'
);

-- Active staff can read patients, update own name, cannot TRUNCATE, cannot mutate google_* or clinic_members
set local role authenticated;
set local request.jwt.claims to '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated","app_metadata":{}}';

select ok(
  (select count(*)::int from public.patients) >= 2,
  'Active staff member can read clinic patients'
);

select is(
  (select count(*)::int from public.access_requests),
  0,
  'Staff member cannot view access requests'
);

select is(
  (select count(*)::int from public.users),
  1,
  'Staff member can only view their own profile in public.users'
);

select lives_ok(
  $$update public.users set full_name = 'Active Staff Updated' where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'$$,
  'Staff member can update their own profile name'
);

select throws_ok(
  $$truncate public.patients$$,
  '42501',
  null,
  'Authenticated users cannot TRUNCATE patients'
);

select throws_ok(
  $$update public.appointments set google_sync_status = 'synced' where id = '66666666-6666-6666-6666-666666666666'$$,
  '42501',
  null,
  'Authenticated users cannot mutate Google Calendar sync columns'
);

select throws_ok(
  $$update public.clinic_members set role = 'admin' where user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'$$,
  '42501',
  null,
  'Staff member cannot promote themselves to admin'
);

-- Deactivated staff loses access immediately even with existing JWT
set local request.jwt.claims to '{"sub":"cccccccc-cccc-cccc-cccc-cccccccccccc","role":"authenticated","app_metadata":{}}';

select is(
  (select count(*)::int from public.patients),
  0,
  'Deactivated staff sees 0 rows in patients'
);

-- Admin can view directory and access requests, but internal.is_super_admin is false
set local request.jwt.claims to '{"sub":"dddddddd-dddd-dddd-dddd-dddddddddddd","role":"authenticated","app_metadata":{}}';

select is(
  (select internal.is_clinic_admin()),
  true,
  'internal.is_clinic_admin returns true for Admin'
);

select is(
  (select internal.is_super_admin()),
  false,
  'internal.is_super_admin returns false for Admin'
);

-- Super Admin has both internal.is_clinic_admin and internal.is_super_admin, and can transfer ownership
set local request.jwt.claims to '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated","app_metadata":{}}';

select is(
  (select count(*)::int from public.access_requests where email = 'pending@example.test'),
  1,
  'Active Super Admin can view access requests'
);

select is(
  (select internal.is_super_admin()),
  true,
  'internal.is_super_admin returns true for Super Admin'
);

-- Finalized visit protection and amend_visit()
reset role;
insert into public.visits (id, patient_id, chief_complaint, finalized_at)
values ('77777777-7777-7777-7777-777777777777', '11111111-1111-1111-1111-111111111111', 'Toothache', now());

set local role authenticated;
set local request.jwt.claims to '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated","app_metadata":{}}';

select throws_ok(
  $$update public.visits set chief_complaint = 'Silent overwrite' where id = '77777777-7777-7777-7777-777777777777'$$,
  '42501',
  null,
  'Finalized visit cannot be overwritten directly'
);

select lives_ok(
  $$select public.amend_visit('77777777-7777-7777-7777-777777777777', 'Updated complaint', null, null, null, null, null, 'Clarified symptom onset')$$,
  'Finalized visit can be amended via amend_visit() with reason'
);

select is(
  (select count(*)::int from public.visit_revisions where visit_id = '77777777-7777-7777-7777-777777777777'),
  1,
  'amend_visit() records append-only revision in visit_revisions'
);

-- File ownership and OP-number permissions are enforced independently of the frontend.
set local role authenticated;
set local request.jwt.claims to '{"sub":"dddddddd-dddd-dddd-dddd-dddddddddddd","role":"authenticated","app_metadata":{}}';
insert into public.patient_files (
  patient_id, category, original_file_name, storage_path, mime_type, file_size, upload_status
) values (
  '11111111-1111-1111-1111-111111111111',
  'document', 'pgtap-admin.pdf',
  '11111111-1111-1111-1111-111111111111/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1.pdf',
  'application/pdf', 128, 'staged'
);

set local request.jwt.claims to '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated","app_metadata":{}}';
insert into public.patient_files (
  patient_id, category, original_file_name, storage_path, mime_type, file_size, upload_status
) values (
  '11111111-1111-1111-1111-111111111111',
  'document', 'pgtap-staff.pdf',
  '11111111-1111-1111-1111-111111111111/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee2.pdf',
  'application/pdf', 128, 'staged'
);

select throws_ok(
  $$select public.delete_own_unfinalized_patient_file((select id from public.patient_files where original_file_name = 'pgtap-admin.pdf'))$$,
  '42501', null, 'A staff member cannot remove someone else''s staged file'
);
select lives_ok(
  $$select public.delete_own_unfinalized_patient_file((select id from public.patient_files where original_file_name = 'pgtap-staff.pdf'))$$,
  'A staff member can remove their own staged file'
);
select throws_ok(
  $$select public.delete_patient_file_admin((select id from public.patient_files where original_file_name = 'pgtap-admin.pdf'))$$,
  '42501', null, 'A staff member cannot use the admin file deletion RPC'
);
select throws_ok(
  $$update public.patients set op_number = 'OP-TEST-RESTRICTED'
    where id = '11111111-1111-1111-1111-111111111111'$$,
  '42501', null, 'A staff member cannot change a saved OP number'
);

set local request.jwt.claims to '{"sub":"dddddddd-dddd-dddd-dddd-dddddddddddd","role":"authenticated","app_metadata":{}}';
select lives_ok(
  $$select public.delete_patient_file_admin((select id from public.patient_files where original_file_name = 'pgtap-admin.pdf'))$$,
  'An admin can use the admin file deletion RPC'
);

-- The public namespace exposes the administrative protocol only to service_role.
reset role;
with administrative as (
  select oid from pg_proc
  where pronamespace = 'public'::regnamespace and proname in (
    'admin_change_staff', 'admin_prepare_staff', 'admin_finish_staff',
    'admin_reject_access_request', 'complete_account_setup_tx'
  )
)
select ok(count(*) = 5 and bool_and(
  has_function_privilege('service_role', oid, 'EXECUTE')
  and not has_function_privilege('authenticated', oid, 'EXECUTE')
  and not has_function_privilege('anon', oid, 'EXECUTE')
), 'Administrative mutations are reachable only through the verified service path') from administrative;

select ok(not exists (
  select from pg_proc where pronamespace = 'public'::regnamespace
    and proname in ('set_staff_role_tx', 'set_staff_status_tx', 'provision_staff_tx')
), 'Legacy staff write RPCs are retired');

select ok(not has_table_privilege('service_role', 'internal.staff_provisioning', 'SELECT')
  and not has_table_privilege('authenticated', 'internal.staff_provisioning', 'SELECT'),
  'Provisioning reservations are private to their RPC owner');

select * from finish();
rollback;
