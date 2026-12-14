-- Pass II invariants (current Phase 12+ schema).
-- Replaces the archived pre-simplification suite (see supabase/tests-archive/README.md).
-- Covers: grant boundaries (PR-14), active-staff RLS gating, appointment
-- overlap exclusion, clinic-hours trigger (20261214163023), and the
-- completed-appointments terminal state.
begin;
select plan(22);

-- Synthetic principals -------------------------------------------------------
insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, is_sso_user, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('11111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'pass2-active@example.com', 'x', now(), false, false, '{}', '{}', now(), now()),
  ('22222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 'pass2-deactivated@example.com', 'x', now(), false, false, '{}', '{}', now(), now());

insert into public.staff (id, email, full_name, role, status)
values
  ('11111111-1111-4111-8111-111111111111', 'pass2-active@example.com', 'Pass2 Active', 'staff', 'active'),
  ('22222222-2222-4222-8222-222222222222', 'pass2-deactivated@example.com', 'Pass2 Deactivated', 'staff', 'deactivated');

insert into public.patients (id, op_number, full_name, sex)
values ('33333333-3333-4333-8333-333333333333', 'OP-PASS2-1', 'Pass2 Patient', 'Female');

-- Grant boundaries -------------------------------------------------------------
select is(has_table_privilege('anon', 'public.patients', 'SELECT'), false, 'anon has no patients SELECT');
select is(has_table_privilege('authenticated', 'public.patients', 'INSERT'), false, 'authenticated has no direct patients INSERT (RPC-only writes)');
select is(has_table_privilege('authenticated', 'public.patients', 'SELECT'), true, 'authenticated has patients SELECT (RLS-gated)');
select is(has_column_privilege('authenticated', 'public.staff', 'role', 'UPDATE'), false, 'staff.role is not client-updatable');
select is(has_column_privilege('authenticated', 'public.staff', 'full_name', 'UPDATE'), true, 'staff.full_name is client-updatable (own profile)');
select is(has_function_privilege('anon', 'public.submit_access_request(text, text, text, text)', 'EXECUTE'), false, 'PR-14: anon cannot execute submit_access_request');
select is(has_function_privilege('authenticated', 'public.submit_access_request(text, text, text, text)', 'EXECUTE'), false, 'PR-14: authenticated cannot execute submit_access_request');
select is(has_function_privilege('service_role', 'public.submit_access_request(text, text, text, text)', 'EXECUTE'), true, 'PR-14: service_role can execute submit_access_request');
select is(has_function_privilege('anon', 'public.save_patient_tx(uuid, jsonb, uuid, bigint, jsonb)', 'EXECUTE'), false, 'anon cannot execute save_patient_tx');
select is(has_function_privilege('authenticated', 'public.save_appointment_tx(uuid, timestamptz, timestamptz, text, text, uuid, timestamptz)', 'EXECUTE'), true, 'authenticated staff can execute save_appointment_tx');

-- RLS role gating ---------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-4111-8111-111111111111', 'role', 'authenticated')::text, true);
select is((select count(*)::int from public.patients where id = '33333333-3333-4333-8333-333333333333'), 1, 'active staff can read patients');

select set_config('request.jwt.claims', json_build_object('sub', '22222222-2222-4222-8222-222222222222', 'role', 'authenticated')::text, true);
select is((select count(*)::int from public.patients where id = '33333333-3333-4333-8333-333333333333'), 0, 'deactivated staff reads no patients');
select is((select internal.staff_role()), null, 'staff_role() is null for deactivated staff');

select set_config('request.jwt.claims', json_build_object('sub', '99999999-9999-4999-8999-999999999999', 'role', 'authenticated')::text, true);
select is((select count(*)::int from public.patients where id = '33333333-3333-4333-8333-333333333333'), 0, 'authenticated non-member reads no patients');
reset role;

-- Appointment invariants (trigger + exclusion) ---------------------------------
-- 2027-01-04 is a Monday; clinic defaults: Mon-Sat 09:00-20:00, 15-min grid.
insert into public.appointments (id, patient_id, start_at, end_at, status, reason)
values ('44444444-4444-4444-8444-444444444444', '33333333-3333-4333-8333-333333333333', '2027-01-04T10:00:00+05:30', '2027-01-04T10:15:00+05:30', 'scheduled', 'invariant seed');

select lives_ok(
  $$insert into public.appointments (id, patient_id, start_at, end_at, status, reason)
    values ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', '2027-01-04T11:00:00+05:30', '2027-01-04T11:15:00+05:30', 'scheduled', 'second slot')$$,
  'valid in-hours aligned appointment inserts');

select throws_ok(
  $$insert into public.appointments (patient_id, start_at, end_at, status)
    values ('33333333-3333-4333-8333-333333333333', '2027-01-04T10:00:00+05:30', '2027-01-04T10:15:00+05:30', 'scheduled')$$,
  '23P01', 'conflicting key value violates exclusion constraint "appointments_no_scheduled_overlap"');

select throws_ok(
  $$insert into public.appointments (patient_id, start_at, end_at, status)
    values ('33333333-3333-4333-8333-333333333333', '2027-01-03T10:00:00+05:30', '2027-01-03T10:15:00+05:30', 'scheduled')$$,
  'PT409', 'The clinic is closed on this day');

select throws_ok(
  $$insert into public.appointments (patient_id, start_at, end_at, status)
    values ('33333333-3333-4333-8333-333333333333', '2027-01-04T08:00:00+05:30', '2027-01-04T08:15:00+05:30', 'scheduled')$$,
  'PT409', 'Appointment is outside clinic hours');

select throws_ok(
  $$insert into public.appointments (patient_id, start_at, end_at, status)
    values ('33333333-3333-4333-8333-333333333333', '2027-01-11T10:07:00+05:30', '2027-01-11T10:22:00+05:30', 'scheduled')$$,
  'PT409', 'Appointment times must align to the scheduling interval');

-- Completed is terminal (trigger-enforced).
insert into public.appointments (id, patient_id, start_at, end_at, status, reason)
values ('66666666-6666-4666-8666-666666666666', '33333333-3333-4333-8333-333333333333', '2027-01-05T11:00:00+05:30', '2027-01-05T11:15:00+05:30', 'scheduled', 'to complete');
update public.appointments set status = 'completed' where id = '66666666-6666-4666-8666-666666666666';

select throws_ok(
  $$update public.appointments set status = 'scheduled' where id = '66666666-6666-4666-8666-666666666666'$$,
  'P0001', 'Completed appointments cannot transition to scheduled');

-- PR-14 runtime denial + trusted path -------------------------------------------
set local role anon;
select throws_ok(
  $$select public.submit_access_request('Pass2 User', 'pass2-anon@example.com', null, null)$$,
  '42501', 'permission denied for function submit_access_request');
reset role;

set local role service_role;
select ok(
  (select (public.submit_access_request('Pass2 User', 'pass2-service@example.com', 'Dentist', null) ->> 'outcome') in ('ok', 'pending')),
  'PR-14 runtime: service_role RPC succeeds');
reset role;

select * from finish();
rollback;
