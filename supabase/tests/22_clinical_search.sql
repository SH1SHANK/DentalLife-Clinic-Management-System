-- Clinical text search (pg_trgm): typo-tolerant diagnosis lookup for
-- authenticated members; unavailable to anon. Transactional + rollback.
begin;
select plan(4);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, is_sso_user, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('f1000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'clinical-search@example.com', 'x', now(), false, false, '{}', '{}', now(), now());

insert into public.staff (id, email, full_name, role, status)
values ('f1000000-0000-4000-8000-000000000001', 'clinical-search@example.com', 'Clinical Search', 'staff', 'active');

insert into public.patients (id, op_number, full_name, sex)
values ('f2000000-0000-4000-8000-000000000002', '2026-9001', 'Clinical Search Patient', 'Female');

insert into public.visits (id, patient_id, visited_at, chief_complaint, diagnosis, finalized_at)
values ('f3000000-0000-4000-8000-000000000003', 'f2000000-0000-4000-8000-000000000002', now(), 'Tooth pain', 'Extraction of molar tooth', now());

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'f1000000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);

-- 1. Typo-tolerant diagnosis match surfaces the patient.
select is(
  (select count(*)::int from public.search_clinical_text('extractoin')),
  1,
  'typo query finds diagnosis via pg_trgm similarity');

-- 2. Snippet carries the matched diagnosis text.
select is(
  (select snippet from public.search_clinical_text('extractoin') limit 1),
  'Extraction of molar tooth',
  'snippet is the matched diagnosis');

-- 3. Short queries return nothing (client also guards, RPC enforces).
select is(
  (select count(*)::int from public.search_clinical_text('ex')),
  0,
  'sub-3-char query returns no rows');
reset role;

-- 4. Anon cannot execute the RPC.
set local role anon;
select throws_ok(
  $$select * from public.search_clinical_text('extraction')$$,
  '42501', 'permission denied for function search_clinical_text');
reset role;

select * from finish();
rollback;
