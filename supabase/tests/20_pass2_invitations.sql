-- Pass II invitation lifecycle (WS1/WS2/WS15 scenarios), current schema.
-- Runs against the isolated local stack: supabase test db
begin;
select plan(32);

create temp table t_token (k text primary key, v text) on commit drop;
grant all on t_token to public;

-- Principals ---------------------------------------------------------------
insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, is_sso_user, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a1000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'pass2-super@example.com', 'x', now(), false, false, '{}', '{}', now(), now()),
  ('a2000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'pass2-admin@example.com', 'x', now(), false, false, '{}', '{}', now(), now()),
  ('a3000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'pass2-staff@example.com', 'x', now(), false, false, '{}', '{}', now(), now()),
  ('a4000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'pass2-invitee@example.com', 'x', now(), false, false, '{}', '{}', now(), now()),
  ('a5000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'pass2-other@example.com', 'x', now(), false, false, '{}', '{}', now(), now()),
  ('a6000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'pass2-applicant@example.com', 'x', now(), false, false, '{}', '{}', now(), now()),
  ('a7000000-0000-4000-8000-000000000007', 'authenticated', 'authenticated', 'pass2-deact@example.com', 'x', now(), false, false, '{}', '{}', now(), now());

insert into public.staff (id, email, full_name, role, status)
values
  ('a1000000-0000-4000-8000-000000000001', 'pass2-super@example.com', 'Pass2 Super', 'super_admin', 'active'),
  ('a2000000-0000-4000-8000-000000000002', 'pass2-admin@example.com', 'Pass2 Admin', 'admin', 'active'),
  ('a3000000-0000-4000-8000-000000000003', 'pass2-staff@example.com', 'Pass2 Staff', 'staff', 'active');

-- sub is seeded after auth users exist; defined via a helper macro pattern:
-- set claims per role before each privileged call.

-- 1. Plain staff cannot create invitations.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'a3000000-0000-4000-8000-000000000003', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select public.create_clinic_invitation('pass2-invitee@example.com', 'Pass2 Invitee', null, 'staff')$$,
  '42501', 'insufficient_privilege');

-- 2. Admin cannot invite administrators (super_admin only).
select set_config('request.jwt.claims', json_build_object('sub', 'a2000000-0000-4000-8000-000000000002', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select public.create_clinic_invitation('pass2-invitee@example.com', 'Pass2 Invitee', null, 'admin')$$,
  '42501', 'Only a Super Admin can invite administrators.');

-- 3-4. Admin creates a staff invitation; token is 64-hex, expiry ~72h.
insert into t_token select 'staff', (public.create_clinic_invitation('pass2-invitee@example.com', 'Pass2 Invitee', 'Dentist', 'staff', 'Welcome aboard', 72) ->> 'token');
select is((select char_length(v) from t_token where k = 'staff'), 64, 'invitation token is 256-bit hex');
select ok((select expires_at from public.clinic_invitations where email = 'pass2-invitee@example.com') > now() + interval '71 hours', 'invitation expires in ~72 hours');

-- 5. Super admin can invite an administrator.
select set_config('request.jwt.claims', json_build_object('sub', 'a1000000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
insert into t_token select 'admin-invite', (public.create_clinic_invitation('pass2-newadmin@example.com', 'Pass2 New Admin', null, 'admin') ->> 'token');
reset role;
select set_config('request.jwt.claims', '', true);

-- (super-admin claims needed again below; set inside each block)

-- 6. validate_invitation works for anon and reports ok + safe fields.
set local role anon;
select is((public.validate_invitation((select v from t_token where k = 'staff')) ->> 'reason'), 'ok', 'validate: fresh token is ok');
select is((public.validate_invitation((select v from t_token where k = 'staff')) ->> 'role'), 'staff', 'validate: role reported');
select is((public.validate_invitation((select v from t_token where k = 'staff')) ->> 'email'), 'pass2-invitee@example.com', 'validate: ok preview includes bound email for prefill');
select is((public.validate_invitation('deadbeef') ->> 'reason'), 'invalid', 'validate: garbage token invalid');
select is((public.validate_invitation('deadbeef') ->> 'email'), null, 'validate: invalid token discloses no email');
reset role;

-- 7. Email mismatch acceptance is rejected.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'a5000000-0000-4000-8000-000000000005', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select public.accept_clinic_invitation((select v from t_token where k = 'staff'))$$,
  '42501', 'Use the email address this invitation was sent to.');

-- 8-9. Correct invitee accepts atomically; membership active with staff role.
select set_config('request.jwt.claims', json_build_object('sub', 'a4000000-0000-4000-8000-000000000004', 'role', 'authenticated')::text, true);
select lives_ok(
  $$select public.accept_clinic_invitation((select v from t_token where k = 'staff'))$$,
  'accept: matched invitee succeeds');
select is((select status || ':' || role from public.staff where id = 'a4000000-0000-4000-8000-000000000004'), 'active:staff', 'accept: active staff membership provisioned');

-- 10. Second acceptance of the same token is rejected (single-use).
select throws_ok(
  $$select public.accept_clinic_invitation((select v from t_token where k = 'staff'))$$,
  'PT409', 'This invitation has already been used.');
reset role;

-- 11. Validate after acceptance reports accepted.
set local role anon;
select is((public.validate_invitation((select v from t_token where k = 'staff')) ->> 'reason'), 'accepted', 'validate: consumed token reports accepted');
reset role;

-- Setup for remaining flows as super admin.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'a1000000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);

-- 13-14. Regenerate rotates token: old invalid, new valid.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'a1000000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
insert into t_token select 'regen-old', (public.create_clinic_invitation('pass2-regen@example.com', 'Pass2 Regen', null, 'staff') ->> 'token');
insert into t_token select 'regen-new', (public.regenerate_clinic_invitation((select id from public.clinic_invitations where email = 'pass2-regen@example.com')) ->> 'token');
set local role anon;
select is((public.validate_invitation((select v from t_token where k = 'regen-old')) ->> 'reason'), 'invalid', 'regenerate: previous token invalid');
select is((public.validate_invitation((select v from t_token where k = 'regen-new')) ->> 'valid'), 'true', 'regenerate: new token valid');
reset role;

-- 15-16. Expired invitation: validate + accept both refuse.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'a1000000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
insert into t_token select 'expired', (public.create_clinic_invitation('pass2-expired@example.com', 'Pass2 Expired', null, 'staff') ->> 'token');
reset role;
update public.clinic_invitations
set created_at = clock_timestamp() - interval '2 hours',
    expires_at = clock_timestamp() - interval '1 hour'
where email = 'pass2-expired@example.com';
set local role anon;
select is((public.validate_invitation((select v from t_token where k = 'expired')) ->> 'reason'), 'expired', 'expired: validate reports expired');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'a5000000-0000-4000-8000-000000000005', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select public.accept_clinic_invitation((select v from t_token where k = 'expired'))$$,
  'PT409', 'This invitation has expired. Ask your administrator for a new link.');
reset role;

-- 17-18. Revoked invitation: validate + accept both refuse.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'a1000000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
select public.revoke_clinic_invitation((select id from public.clinic_invitations where email = 'pass2-regen@example.com'));
reset role;
set local role anon;
select is((public.validate_invitation((select v from t_token where k = 'regen-new')) ->> 'reason'), 'revoked', 'revoked: validate reports revoked');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'a5000000-0000-4000-8000-000000000005', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select public.accept_clinic_invitation((select v from t_token where k = 'regen-new'))$$,
  'PT409', 'This invitation has been revoked. Ask your administrator for a new link.');
reset role;

-- 19-22. Approval issues an invitation; applicant onboards through it.
insert into public.access_requests (id, full_name, email, designation, status)
values ('b1000000-0000-4000-8000-000000000001', 'Pass2 Applicant', 'pass2-applicant@example.com', 'Hygienist', 'pending');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'a2000000-0000-4000-8000-000000000002', 'role', 'authenticated')::text, true);
insert into t_token select 'applicant', (public.approve_access_request_with_invitation('b1000000-0000-4000-8000-000000000001', 'staff') ->> 'token');
reset role;
select is((select status from public.access_requests where id = 'b1000000-0000-4000-8000-000000000001'), 'approved', 'approve: request approved, membership pending onboarding');
select is((select count(*)::int from public.clinic_invitations where email = 'pass2-applicant@example.com' and access_request_id = 'b1000000-0000-4000-8000-000000000001' and accepted_at is null), 1, 'approve: outstanding invitation linked to request');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'a6000000-0000-4000-8000-000000000006', 'role', 'authenticated')::text, true);
select lives_ok(
  $$select public.accept_clinic_invitation((select v from t_token where k = 'applicant'))$$,
  'approve: applicant accepts invitation');
select is((select status || ':' || role from public.staff where id = 'a6000000-0000-4000-8000-000000000006'), 'active:staff', 'approve: applicant membership active after acceptance');
reset role;

-- 23-24. Deactivated member cannot accept (invitation not consumed).
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'a1000000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
insert into t_token select 'deact', (public.create_clinic_invitation('pass2-deact@example.com', 'Pass2 Deact', null, 'staff') ->> 'token');
reset role;
insert into public.staff (id, email, full_name, role, status)
values ('a7000000-0000-4000-8000-000000000007', 'pass2-deact@example.com', 'Pass2 Deact', 'staff', 'deactivated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'a7000000-0000-4000-8000-000000000007', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select public.accept_clinic_invitation((select v from t_token where k = 'deact'))$$,
  'PT409', 'Your clinic membership is deactivated. Contact your administrator.');
reset role;
select is((select accepted_at from public.clinic_invitations where email = 'pass2-deact@example.com'), null, 'deactivated acceptance does not consume invitation');

-- 25-26. submit_access_request v2: service_role only; message stored; duplicate short-circuit.
set local role service_role;
select is((public.submit_access_request('Pass2 Walker', 'pass2-walker@example.com', 'Receptionist', 'Interested in joining') ->> 'outcome'), 'ok', 'submit v2: service_role submits with message');
reset role;
select is((select message from public.access_requests where email = 'pass2-walker@example.com'), 'Interested in joining', 'submit v2: message stored');
set local role service_role;
select is((public.submit_access_request('Pass2 Walker', 'pass2-walker@example.com', null, null) ->> 'outcome'), 'ok', 'submit v2: duplicate pending short-circuits');
select is((select count(*)::int from public.access_requests where email = 'pass2-walker@example.com'), 1, 'submit v2: no duplicate row');
reset role;

-- 27. Admin activity feed contains invitation events; staff are denied.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'a3000000-0000-4000-8000-000000000003', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select * from public.list_admin_activity(10)$$,
  '42501', 'insufficient_privilege');
select set_config('request.jwt.claims', json_build_object('sub', 'a2000000-0000-4000-8000-000000000002', 'role', 'authenticated')::text, true);
select ok((select count(*) >= 1 from public.list_admin_activity(50) where action = 'invitation_created'), 'activity: admin sees invitation_created events');
reset role;

select * from finish();
rollback;
