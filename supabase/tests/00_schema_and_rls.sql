-- DentalLife Phase 1.1: pgTAP Integrity & Authorization Test Suite
-- Run with: supabase test db (requires local Docker + Supabase stack)

begin;
select plan(32);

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
    values ('11111111-1111-1111-1111-111111111111', '2026-12-10 10:00+05:30', '2026-12-10 09:30+05:30')$$,
  '23514',
  null,
  'Appointment with end_at <= start_at is rejected'
);

-- 5. Overlapping scheduled appointments rejected; adjacent accepted
insert into public.appointments (id, patient_id, start_at, end_at, status)
values ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '2026-12-10 10:00+05:30', '2026-12-10 10:30+05:30', 'scheduled');

select is(
  (select count(*)::int from public.google_calendar_sync_jobs where appointment_id = '22222222-2222-2222-2222-222222222222'),
  1,
  'Creating an appointment queues one Google Calendar sync job'
);

update public.appointments
set end_at = '2026-12-10 10:20+05:30'
where id = '22222222-2222-2222-2222-222222222222';

select is(
  (select count(*)::int from public.google_calendar_sync_jobs where appointment_id = '22222222-2222-2222-2222-222222222222'),
  2,
  'Rescheduling an appointment creates a new durable sync revision'
);

select throws_ok(
  $$insert into public.appointments (patient_id, start_at, end_at, status)
    values ('11111111-1111-1111-1111-111111111111', '2026-12-10 10:15+05:30', '2026-12-10 10:45+05:30', 'scheduled')$$,
  '23P01',
  null,
  'Overlapping scheduled appointment is rejected'
);

select lives_ok(
  $$insert into public.appointments (patient_id, start_at, end_at, status)
    values ('11111111-1111-1111-1111-111111111111', '2026-12-10 10:30+05:30', '2026-12-10 11:00+05:30', 'scheduled')$$,
  'Adjacent appointment [10:30, 11:00) is accepted'
);

-- 6. Cancelled appointment does not block slot
insert into public.appointments (patient_id, start_at, end_at, status)
values ('11111111-1111-1111-1111-111111111111', '2026-12-10 11:00+05:30', '2026-12-10 11:30+05:30', 'cancelled');

update public.appointments set status = 'cancelled'
where id = '22222222-2222-2222-2222-222222222222';

select is(
  (select operation from public.google_calendar_sync_jobs where appointment_id = '22222222-2222-2222-2222-222222222222' order by revision desc limit 1),
  'cancel',
  'Cancelling an appointment queues Google event cancellation'
);

select lives_ok(
  $$insert into public.appointments (patient_id, start_at, end_at, status)
    values ('11111111-1111-1111-1111-111111111111', '2026-12-10 11:00+05:30', '2026-12-10 11:30+05:30', 'scheduled')$$,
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
values ('66666666-6666-6666-6666-666666666666', '11111111-1111-1111-1111-111111111111', '2026-12-10 12:00+05:30', '2026-12-10 12:30+05:30', 'scheduled');
update public.patients set email = 'synthetic@example.test'
where id = '11111111-1111-1111-1111-111111111111';

select is(
  (select count(*)::int from public.google_calendar_sync_jobs where appointment_id = '66666666-6666-6666-6666-666666666666'),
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
  $$select * from public.google_calendar_connections$$,
  '42501',
  null,
  'Authenticated users cannot read encrypted Google tokens'
);

select throws_ok(
  $$select * from public.google_calendar_sync_jobs$$,
  '42501',
  null,
  'Authenticated users cannot read internal synchronization jobs'
);

-- 10. Hierarchical RBAC, public.users & Single Super Admin invariant tests
reset role;
insert into auth.users (id, email)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'cloud.dentallife@gmail.com'),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'clinic.admin@example.test'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'staff.active@example.test'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'staff.inactive@example.test')
on conflict (id) do nothing;

insert into public.users (id, full_name, email, role, status)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Super Admin', 'cloud.dentallife@gmail.com', 'super_admin', 'active'),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Clinic Admin', 'clinic.admin@example.test', 'admin', 'active'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Active Staff', 'staff.active@example.test', 'staff', 'active'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Inactive Staff', 'staff.inactive@example.test', 'staff', 'deactivated');

insert into public.access_requests (full_name, email, designation, status)
values ('Pending User', 'pending@example.test', 'Receptionist', 'pending');

select throws_ok(
  $$insert into public.users (id, full_name, email, role, status)
    values ('99999999-9999-9999-9999-999999999999', 'Fake Super', 'fake.super@example.test', 'super_admin', 'active')$$,
  'P0001',
  null,
  'Non-Super-Admin email cannot be assigned super_admin role'
);

select throws_ok(
  $$update public.users set status = 'deactivated'
    where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'$$,
  'P0001',
  null,
  'Active Super Admin cannot be deactivated'
);

-- Active staff can read patients, update own name, cannot view other users or promote self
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
  $$update public.users set role = 'admin' where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'$$,
  '42501',
  null,
  'Staff member cannot promote themselves to admin'
);

select throws_ok(
  $$update public.users set status = 'deactivated' where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'$$,
  '42501',
  null,
  'Users cannot modify their own status'
);

-- Deactivated staff loses access immediately
set local request.jwt.claims to '{"sub":"cccccccc-cccc-cccc-cccc-cccccccccccc","role":"authenticated","app_metadata":{}}';

select is(
  (select count(*)::int from public.patients),
  0,
  'Deactivated staff sees 0 rows in patients'
);

-- Admin can view directory and access requests, but is_super_admin is false
set local request.jwt.claims to '{"sub":"dddddddd-dddd-dddd-dddd-dddddddddddd","role":"authenticated","app_metadata":{}}';

select is(
  (select public.is_clinic_admin()),
  true,
  'is_clinic_admin returns true for Admin'
);

select is(
  (select public.is_super_admin()),
  false,
  'is_super_admin returns false for Admin'
);

-- Super Admin has both is_clinic_admin and is_super_admin
set local request.jwt.claims to '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated","app_metadata":{}}';

select is(
  (select count(*)::int from public.access_requests),
  1,
  'Active Super Admin can view access requests'
);

select is(
  (select public.is_super_admin()),
  true,
  'is_super_admin returns true for Super Admin'
);

select * from finish();
rollback;
