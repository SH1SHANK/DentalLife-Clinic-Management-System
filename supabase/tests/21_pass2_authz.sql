-- Pass II authz hardening: role hierarchy, duplicate/outstanding invitation
-- rules, non-member RPC denial, submit rate limiting, legacy retirement.
begin;
select plan(15);

create temp table t_token (k text primary key, v text) on commit drop;
grant all on t_token to public;

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, is_sso_user, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('c1000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'pass2-super@example.com', 'x', now(), false, false, '{}', '{}', now(), now()),
  ('c2000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'pass2-admin@example.com', 'x', now(), false, false, '{}', '{}', now(), now()),
  ('c3000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'pass2-staff@example.com', 'x', now(), false, false, '{}', '{}', now(), now()),
  ('c4000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'pass2-member@example.com', 'x', now(), false, false, '{}', '{}', now(), now()),
  ('c5000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'pass2-nonmember@example.com', 'x', now(), false, false, '{}', '{}', now(), now());

insert into public.staff (id, email, full_name, role, status)
values
  ('c1000000-0000-4000-8000-000000000001', 'pass2-super@example.com', 'Pass2 Super', 'super_admin', 'active'),
  ('c2000000-0000-4000-8000-000000000002', 'pass2-admin@example.com', 'Pass2 Admin', 'admin', 'active'),
  ('c3000000-0000-4000-8000-000000000003', 'pass2-staff@example.com', 'Pass2 Staff', 'staff', 'active'),
  ('c4000000-0000-4000-8000-000000000004', 'pass2-member@example.com', 'Pass2 Member', 'staff', 'active');

-- 1. super_admin is not an invitable role.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c1000000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select public.create_clinic_invitation('pass2-x@example.com', 'Pass2 X', null, 'super_admin')$$,
  'PT400', 'Choose the Staff or Administrator role.');

-- 2-3. Re-creating for the same email invalidates the previous token; exactly one outstanding.
insert into t_token select 'first', (public.create_clinic_invitation('pass2-dupe@example.com', 'Pass2 Dupe', null, 'staff') ->> 'token');
insert into t_token select 'second', (public.create_clinic_invitation('pass2-dupe@example.com', 'Pass2 Dupe', null, 'staff') ->> 'token');
reset role;
set local role anon;
select is((public.validate_invitation((select v from t_token where k = 'first')) ->> 'reason'), 'revoked', 're-create invalidates previous token (revoked)');
reset role;
select is((select count(*)::int from public.clinic_invitations where email = 'pass2-dupe@example.com' and accepted_at is null and revoked_at is null), 1, 'exactly one outstanding invitation per email');

-- 4. Already-active member cannot accept a (stale) invitation.
insert into public.staff (id, email, full_name, role, status)
values ('c5000000-0000-4000-8000-000000000005', 'pass2-nonmember@example.com', 'Pass2 Nonmember', 'staff', 'active');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c1000000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
insert into t_token select 'member-inv', (public.create_clinic_invitation('pass2-member2@example.com', 'Pass2 Member2', null, 'staff') ->> 'token');
reset role;
-- Point the invitation at the existing member's email by direct row update
-- (simulates an invitation issued before membership existed), then accept.
update public.clinic_invitations set email = 'pass2-nonmember@example.com' where email = 'pass2-member2@example.com';
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c5000000-0000-4000-8000-000000000005', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select public.accept_clinic_invitation((select v from t_token where k = 'member-inv'))$$,
  'PT409', 'You are already a clinic member. Sign in instead.');
reset role;

-- 5. Non-member authenticated RPC denial (save_patient_tx).
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '99999999-9999-4999-8999-999999999999', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select public.save_patient_tx(gen_random_uuid(), '{}'::jsonb, null, null, null)$$,
  '42501', 'insufficient_privilege');
reset role;

-- 6-7. Role hierarchy: staff cannot self-promote; admin cannot promote.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c3000000-0000-4000-8000-000000000003', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select public.change_staff('c3000000-0000-4000-8000-000000000003', 'promote_to_admin')$$,
  '42501', 'insufficient_privilege');
select set_config('request.jwt.claims', json_build_object('sub', 'c2000000-0000-4000-8000-000000000002', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select public.change_staff('c3000000-0000-4000-8000-000000000003', 'promote_to_admin')$$,
  '42501', 'insufficient_privilege');
reset role;

-- 8-9. Super admin demote/reactivate lifecycle on a target admin account.
insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, is_sso_user, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('c6000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'pass2-target@example.com', 'x', now(), false, false, '{}', '{}', now(), now());
insert into public.staff (id, email, full_name, role, status)
values ('c6000000-0000-4000-8000-000000000006', 'pass2-target@example.com', 'Pass2 Target', 'admin', 'active');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c1000000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
select lives_ok(
  $$select public.change_staff('c6000000-0000-4000-8000-000000000006', 'demote_to_staff')$$,
  'super admin demotes admin to staff');
select is((select role from public.staff where id = 'c6000000-0000-4000-8000-000000000006'), 'staff', 'demotion applied');
select lives_ok(
  $$select public.change_staff('c6000000-0000-4000-8000-000000000006', 'deactivate')$$,
  'super admin deactivates member');
select is((select status from public.staff where id = 'c6000000-0000-4000-8000-000000000006'), 'deactivated', 'deactivation applied');
reset role;

-- 10. Self-targeted change is always refused (final-owner/self protection path).
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c1000000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select public.change_staff('c1000000-0000-4000-8000-000000000001', 'deactivate')$$,
  '42501', 'insufficient_privilege');
reset role;

-- 11-12. Submit rate limit: 21st within the window is rate_limited; only 20 rows stored.
create temp table t_outcomes (n int, outcome text) on commit drop;
grant all on t_outcomes to public;
set local role service_role;
do $$
declare i int;
begin
  for i in 1..21 loop
    insert into t_outcomes select i, (public.submit_access_request('Walker ' || i, 'walker' || i || '@example.com', null, null) ->> 'outcome');
  end loop;
end $$;
select is((select outcome from t_outcomes where n = 21), 'rate_limited', '21st submission within window is rate_limited');
select is((select count(*)::int from public.access_requests where email like 'walker%@example.com'), 20, 'exactly 20 requests stored under the cap');
reset role;

-- 13. Legacy provisioning RPC retired.
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'authorize_staff'), 0, 'authorize_staff dropped');

select * from finish();
rollback;
