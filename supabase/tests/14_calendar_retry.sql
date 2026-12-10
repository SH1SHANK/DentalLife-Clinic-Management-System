begin;
select plan(7);

insert into auth.users (id, email, email_confirmed_at) values
  ('7c140000-0000-4000-8000-000000000001', 'phase10-staff@example.test', now()),
  ('7c140000-0000-4000-8000-000000000002', 'phase10-nonmember@example.test', now());
insert into public.users (id, full_name)
values ('7c140000-0000-4000-8000-000000000001', 'Phase 10 Staff');
insert into public.clinic_members (clinic_id, user_id, role, status)
values ('00000000-0000-0000-0000-000000000001', '7c140000-0000-4000-8000-000000000001', 'staff', 'active');
insert into public.appointments (id, patient_id, start_at, end_at, status)
select '7c140000-0000-4000-8000-000000000003', id, '2030-01-01T09:00:00Z', '2030-01-01T09:30:00Z', 'cancelled'
from public.patients order by id limit 1;

select ok(not has_function_privilege('anon', 'public.retry_google_calendar_sync(uuid)', 'execute'),
  'anonymous users cannot execute the Calendar retry');

set local role authenticated;
set local request.jwt.claims = '{"sub":"7c140000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok($$select public.retry_google_calendar_sync('7c140000-0000-4000-8000-000000000003')$$,
  'PT403', null, 'nonmembers cannot enqueue a Calendar retry');

set local request.jwt.claims = '{"sub":"7c140000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok($$select public.retry_google_calendar_sync('not-a-uuid')$$,
  '22P02', null, 'the RPC rejects malformed appointment identifiers');
select throws_ok($$select public.retry_google_calendar_sync('7c140000-0000-4000-8000-000000000004')$$,
  'PT404', null, 'an unknown appointment does not enqueue a retry');
select lives_ok($$select public.retry_google_calendar_sync('7c140000-0000-4000-8000-000000000003')$$,
  'active staff can retry a Calendar appointment');

reset role;
select is((select operation from internal.google_calendar_sync_jobs
           where appointment_id = '7c140000-0000-4000-8000-000000000003' order by revision desc limit 1),
  'cancel', 'a cancelled appointment retries deletion of the external event');

update auth.users set banned_until = now() + interval '1 hour' where id = '7c140000-0000-4000-8000-000000000001';
set local role authenticated;
select throws_ok($$select public.retry_google_calendar_sync('7c140000-0000-4000-8000-000000000003')$$,
  'PT403', null, 'a banned user cannot retry using an old token');

select * from finish();
rollback;
