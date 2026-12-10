-- Phase 10.1: Radical simplification RPCs (submit_clinic_access_request, change_clinic_staff)
begin;
select plan(13);

-- Fixtures
insert into auth.users (id, email, email_confirmed_at) values
  ('a1010000-0000-4000-8000-000000000001', 'p101.super@example.test', now()),
  ('a1010000-0000-4000-8000-000000000002', 'p101.admin@example.test', now()),
  ('a1010000-0000-4000-8000-000000000003', 'p101.staff@example.test', now());

insert into public.users (id, full_name) values
  ('a1010000-0000-4000-8000-000000000001', 'P101 Super'),
  ('a1010000-0000-4000-8000-000000000002', 'P101 Admin'),
  ('a1010000-0000-4000-8000-000000000003', 'P101 Staff');

insert into public.clinic_members (clinic_id, user_id, role, status) values
  ('00000000-0000-0000-0000-000000000001', 'a1010000-0000-4000-8000-000000000001', 'super_admin', 'active'),
  ('00000000-0000-0000-0000-000000000001', 'a1010000-0000-4000-8000-000000000002', 'admin', 'active'),
  ('00000000-0000-0000-0000-000000000001', 'a1010000-0000-4000-8000-000000000003', 'staff', 'active');

-- 1) submit_clinic_access_request (anon)
set local role anon;
select is(
  public.submit_clinic_access_request('A', 'bad-email')->>'outcome',
  'validation', 'submit_clinic_access_request rejects invalid input');

select is(
  public.submit_clinic_access_request('Existing Staff', 'p101.staff@example.test')->>'outcome',
  'ok', 'submit_clinic_access_request returns generic ok for existing member');

reset role;
select is(
  (select count(*)::int from public.access_requests where lower(email) = 'p101.staff@example.test'),
  0, 'existing member email does not insert an access_requests row');

set local role anon;
select is(
  public.submit_clinic_access_request('New Applicant', 'p101.new@example.test', 'Dentist')->>'outcome',
  'ok', 'submit_clinic_access_request accepts valid new applicant');

reset role;
select is(
  (select count(*)::int from public.access_requests where lower(email) = 'p101.new@example.test'),
  1, 'valid new applicant inserts pending access_requests row');

-- Rate-limit check (>=20 requests in 5 minutes)
insert into public.access_requests (full_name, email, status, requested_at)
select 'Rate ' || g, 'p101.rate' || g || '@example.test', 'pending', now()
from generate_series(1, 20) as g;

set local role anon;
select is(
  public.submit_clinic_access_request('Over Limit', 'p101.over@example.test')->>'outcome',
  'rate_limited', 'submit_clinic_access_request enforces 20-per-5-min rate limit');

-- 2) change_clinic_staff (authenticated)
reset role;
select ok(
  not has_function_privilege('anon', 'public.change_clinic_staff(uuid, text)', 'execute'),
  'anon cannot execute change_clinic_staff');

set local role authenticated;
set local request.jwt.claims to '{"sub":"a1010000-0000-4000-8000-000000000003","role":"authenticated"}';
select throws_ok(
  $$select public.change_clinic_staff('a1010000-0000-4000-8000-000000000002'::uuid, 'deactivate')$$,
  'PT403', null, 'staff cannot call change_clinic_staff');

set local request.jwt.claims to '{"sub":"a1010000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok(
  $$select public.change_clinic_staff('a1010000-0000-4000-8000-000000000003'::uuid, 'promote_to_admin')$$,
  'PT403', null, 'admin cannot promote staff via change_clinic_staff');

select is(
  public.change_clinic_staff('a1010000-0000-4000-8000-000000000003'::uuid, 'deactivate')->>'status',
  'deactivated', 'admin deactivates staff via change_clinic_staff');

set local request.jwt.claims to '{"sub":"a1010000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  public.change_clinic_staff('a1010000-0000-4000-8000-000000000003'::uuid, 'reactivate')->>'status',
  'active', 'super_admin reactivates staff via change_clinic_staff');

select is(
  public.change_clinic_staff('a1010000-0000-4000-8000-000000000003'::uuid, 'promote_to_admin')->>'role',
  'admin', 'super_admin promotes staff via change_clinic_staff');

-- 3) Schema simplification check
reset role;
select is(
  (select count(*)::int from information_schema.columns
   where table_schema = 'internal'
     and table_name = 'patient_file_reconciliation_state'
     and column_name in ('cursor_text', 'cursor_offset')),
  0, 'unused reconciliation cursor columns removed');

select * from finish();
rollback;
