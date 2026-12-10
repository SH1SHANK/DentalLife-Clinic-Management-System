-- Phase 10.2: acceptance hardening (submit_clinic_access_request input
-- guards, authenticated-RPC actor guarantees, cutover compatibility wrappers)
begin;
select plan(20);

-- Fixtures
insert into auth.users (id, email, email_confirmed_at) values
  ('a1020000-0000-4000-8000-000000000001', 'p102.admin@example.test', now()),
  ('a1020000-0000-4000-8000-000000000002', 'p102.staff@example.test', now()),
  ('a1020000-0000-4000-8000-000000000003', 'p102.bannedadmin@example.test', now());
insert into public.users (id, full_name) values
  ('a1020000-0000-4000-8000-000000000001', 'P102 Admin'),
  ('a1020000-0000-4000-8000-000000000002', 'P102 Staff'),
  ('a1020000-0000-4000-8000-000000000003', 'P102 Banned Admin');
insert into public.clinic_members (clinic_id, user_id, role, status) values
  ('00000000-0000-0000-0000-000000000001', 'a1020000-0000-4000-8000-000000000001', 'admin', 'active'),
  ('00000000-0000-0000-0000-000000000001', 'a1020000-0000-4000-8000-000000000002', 'staff', 'active'),
  ('00000000-0000-0000-0000-000000000001', 'a1020000-0000-4000-8000-000000000003', 'admin', 'active');
update auth.users set banned_until = now() + interval '1 year'
  where id = 'a1020000-0000-4000-8000-000000000003';
insert into public.access_requests (id, clinic_id, email, full_name, status)
values ('a1020000-0000-4000-8000-000000000010',
        '00000000-0000-0000-0000-000000000001', 'p102.pending@example.test', 'P102 Pending', 'pending');

-- 1) submit_clinic_access_request input-size and control-char guards (anon)
set local role anon;
select is(
  public.submit_clinic_access_request(repeat('x', 1001), 'p102.big@example.test')->>'outcome',
  'validation', 'oversized full name is rejected before normalization');
select is(
  public.submit_clinic_access_request('Valid Name', repeat('a', 250) || '@example.test')->>'outcome',
  'validation', 'oversized email is rejected before normalization');
select is(
  public.submit_clinic_access_request('Valid Name', 'p102.bigdesig@example.test', repeat('d', 1001))->>'outcome',
  'validation', 'oversized designation is rejected');
select is(
  public.submit_clinic_access_request(E'Bad\nName', 'p102.ctrl@example.test')->>'outcome',
  'validation', 'control characters in full name are rejected');
select is(
  public.submit_clinic_access_request('Duplicate Pending', 'p102.pending@example.test')->>'outcome',
  'ok', 'duplicate pending submission returns the generic confirmation');

reset role;
select is(
  (select count(*)::int from public.access_requests
   where email in ('p102.big@example.test', 'p102.bigdesig@example.test', 'p102.ctrl@example.test')),
  0, 'rejected oversized/control submissions insert no rows');
select is(
  (select count(*)::int from public.access_requests where lower(email) = 'p102.pending@example.test'),
  1, 'duplicate pending submission inserts no second row');

-- 2) Authenticated RPCs reject missing and banned actors
set local role authenticated;
set local request.jwt.claims to '{"role":"authenticated"}';
select throws_ok(
  $$select public.change_clinic_staff('a1020000-0000-4000-8000-000000000002'::uuid, 'deactivate')$$,
  'PT403', null, 'change_clinic_staff rejects a null actor');
select throws_ok(
  $$select public.reject_clinic_access_request('a1020000-0000-4000-8000-000000000010'::uuid)$$,
  'PT403', null, 'reject_clinic_access_request rejects a null actor');
select throws_ok(
  $$select public.complete_my_account_setup('Name', null, null)$$,
  'PT403', null, 'complete_my_account_setup rejects a null actor');

set local request.jwt.claims to '{"sub":"a1020000-0000-4000-8000-000000000003","role":"authenticated"}';
select throws_ok(
  $$select public.change_clinic_staff('a1020000-0000-4000-8000-000000000002'::uuid, 'deactivate')$$,
  'PT403', null, 'banned administrator cannot call change_clinic_staff');

-- 3) Cutover compatibility wrappers
reset role;
select ok(
  not has_function_privilege('anon', 'public.has_clinic_member_email(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.has_clinic_member_email(text)', 'execute'),
  'anon/authenticated cannot execute has_clinic_member_email');
select ok(
  not has_function_privilege('authenticated', 'public.get_operational_diagnostics(uuid)', 'execute'),
  'authenticated cannot execute get_operational_diagnostics(uuid)');

set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';
select is(
  public.has_clinic_member_email('P102.STAFF@example.test'),
  true, 'has_clinic_member_email matches members case-insensitively for service_role');
select is(
  public.has_clinic_member_email('p102.nobody@example.test'),
  false, 'has_clinic_member_email is false for non-members');
select ok(
  (public.get_operational_diagnostics('a1020000-0000-4000-8000-000000000001'::uuid) ? 'vault_config'),
  'get_operational_diagnostics(uuid) delegates for an active administrator');
select throws_ok(
  $$select public.get_operational_diagnostics('a1020000-0000-4000-8000-000000000002'::uuid)$$,
  'PT403', null, 'get_operational_diagnostics(uuid) rejects a non-admin actor');
select throws_ok(
  $$select public.get_operational_diagnostics('a1020000-0000-4000-8000-000000000003'::uuid)$$,
  'PT403', null, 'get_operational_diagnostics(uuid) rejects a banned actor');

select public.save_patient_file_reconciliation_state(
  'p102_scan', '2026-12-10T00:00:00Z'::timestamptz,
  'a1020000-0000-4000-8000-000000000002'::uuid, 'ignored-cursor', 7, false);
select is(
  (select cursor_text is null and cursor_offset = 0
        and cursor_id = 'a1020000-0000-4000-8000-000000000002'::uuid
   from public.get_patient_file_reconciliation_state('p102_scan')),
  true, 'legacy reconciliation save/get round-trips reserved cursor, text/offset constant');

-- 4) Rate-limit supporting indexes exist
reset role;
select ok(
  exists (select 1 from pg_indexes where schemaname = 'public'
          and indexname = 'access_requests_requested_recent_idx')
  and exists (select 1 from pg_indexes where schemaname = 'public'
          and indexname = 'access_requests_email_recent_idx'),
  'access-request rate-limit indexes exist');

select * from finish();
rollback;
