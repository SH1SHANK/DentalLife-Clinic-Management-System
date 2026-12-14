begin;
select plan(6);

insert into auth.users (id, email, email_confirmed_at) values
  ('7c160000-0000-4000-8000-000000000001', 'phase10-staff@example.test', now()),
  ('7c160000-0000-4000-8000-000000000002', 'phase10-admin@example.test', now());
insert into public.users (id, full_name) values
  ('7c160000-0000-4000-8000-000000000001', 'Phase 10 Staff'),
  ('7c160000-0000-4000-8000-000000000002', 'Phase 10 Admin');
insert into public.clinic_members (clinic_id, user_id, role, status) values
  ('00000000-0000-0000-0000-000000000001', '7c160000-0000-4000-8000-000000000001', 'staff', 'active'),
  ('00000000-0000-0000-0000-000000000001', '7c160000-0000-4000-8000-000000000002', 'admin', 'active');
insert into public.access_requests (id, clinic_id, email, full_name)
values ('7c160000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000001', 'phase10-request@example.com', 'Phase 10 Request');
insert into internal.patient_file_deletions (id, file_id, patient_id, storage_path, status, attempts)
select '7c160000-0000-4000-8000-000000000004', gen_random_uuid(), id, 'phase10-test.pdf', 'failed', 8
from public.patients order by id limit 1;

set local role authenticated;
set local request.jwt.claims = '{"sub":"7c160000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok($$select public.reject_clinic_access_request('7c160000-0000-4000-8000-000000000003')$$,
  'PT403', null, 'staff cannot reject an access request');
select throws_ok($$select public.retry_failed_patient_file_deletion('7c160000-0000-4000-8000-000000000004')$$,
  'PT403', null, 'staff cannot retry a file deletion');

set local request.jwt.claims = '{"sub":"7c160000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(public.reject_clinic_access_request('7c160000-0000-4000-8000-000000000003')->>'rejected',
  'true', 'active administrator can reject a request');
select is((select reviewed_by from public.access_requests where id = '7c160000-0000-4000-8000-000000000003'),
  auth.uid(), 'reviewer comes from the JWT');
select ok(public.retry_failed_patient_file_deletion('7c160000-0000-4000-8000-000000000004'),
  'active administrator can retry a failed deletion');
select throws_ok($$select public.retry_failed_patient_file_deletion('7c160000-0000-4000-8000-000000000004')$$,
  'PT404', null, 'a duplicate retry cannot modify the pending job');

select * from finish();
rollback;
