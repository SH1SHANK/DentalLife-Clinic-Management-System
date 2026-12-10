begin;
select plan(7);

insert into auth.users (id, email, email_confirmed_at) values
  ('7c120000-0000-4000-8000-000000000001', 'phase10-staff@example.test', now()),
  ('7c120000-0000-4000-8000-000000000002', 'phase10-nonmember@example.test', now());
insert into public.users (id, full_name)
values ('7c120000-0000-4000-8000-000000000001', 'Phase 10 Staff');
insert into public.clinic_members (clinic_id, user_id, role, status)
values ('00000000-0000-0000-0000-000000000001', '7c120000-0000-4000-8000-000000000001', 'staff', 'active');

insert into public.patients (op_number, full_name, phone, phone_secondary, email, updated_at, archived_at) values
  ('P10-BEFORE', 'Phase 10 Benchmark', '9900000012', '9900000011', 'phase10-before@example.com', now() - interval '2 days', null),
  ('P10-AFTER', 'Phase 10 Benchmark', '9900000020', null, 'phase10-after@example.com', now() - interval '1 day', null),
  ('P10-ARCHIVED', 'Phase 10 Benchmark', null, null, 'phase10-archived@example.com', now(), now()),
  ('P10-PROJECTION', 'Phase 10 50% off', null, null, 'phase10-projection@example.com', now(), null);

select ok(not has_function_privilege('anon', 'public.search_active_patients(text,text,integer)', 'execute'),
  'anonymous callers have no directory search grant');

set local role authenticated;
set local request.jwt.claims = '{"sub":"7c120000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok($$select public.search_active_patients('%Benchmark%', '%Benchmark%', 20)$$,
  'PT403', null, 'authenticated nonmembers cannot query the directory');

set local request.jwt.claims = '{"sub":"7c120000-0000-4000-8000-000000000001","role":"authenticated"}';
select results_eq(
  $$select op_number from public.search_active_patients('%BENCHMARK%', '%BENCHMARK%', 20)$$,
  $$values ('P10-AFTER'::text), ('P10-BEFORE'::text)$$,
  'case-insensitive name matching preserves newest-first ordering and excludes archived rows');
select is((select op_number from public.search_active_patients('%BENCHMARK%', '%BENCHMARK%', 1)),
  'P10-AFTER', 'the caller limit is enforced before returning rows');
select is((select op_number from public.search_active_patients('%9900000011%', '%9900000011%', 20)),
  'P10-BEFORE', 'secondary phone numbers are searchable');
select is((select email from public.search_active_patients('%50\%%', '%50\%%', 20)),
  'phase10-projection@example.com', 'escaped wildcard remains literal and the appointment projection can include email');

reset role;
update auth.users set banned_until = now() + interval '1 hour' where id = '7c120000-0000-4000-8000-000000000001';
set local role authenticated;
select throws_ok($$select public.search_active_patients('%Benchmark%', '%Benchmark%', 20)$$,
  'PT403', null, 'a banned member cannot reuse a token to search the directory');

select * from finish();
rollback;
