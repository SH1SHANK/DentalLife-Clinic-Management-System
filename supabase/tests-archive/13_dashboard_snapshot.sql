begin;
select plan(6);

insert into auth.users (id, email, email_confirmed_at) values
  ('7c130000-0000-4000-8000-000000000001', 'phase10-staff@example.test', now()),
  ('7c130000-0000-4000-8000-000000000002', 'phase10-admin@example.test', now());
insert into public.users (id, full_name) values
  ('7c130000-0000-4000-8000-000000000001', 'Phase 10 Staff'),
  ('7c130000-0000-4000-8000-000000000002', 'Phase 10 Admin');
insert into public.clinic_members (clinic_id, user_id, role, status) values
  ('00000000-0000-0000-0000-000000000001', '7c130000-0000-4000-8000-000000000001', 'staff', 'active'),
  ('00000000-0000-0000-0000-000000000001', '7c130000-0000-4000-8000-000000000002', 'admin', 'active');

insert into public.patients (id, op_number, full_name, email, created_at, archived_at) values
  ('7c130000-0000-4000-8000-000000000010', 'P10-DASH-ACTIVE', 'Phase 10 Active', 'phase10-active@example.com', '2030-01-01', null),
  ('7c130000-0000-4000-8000-000000000011', 'P10-DASH-ARCHIVED', 'Phase 10 Archived', 'phase10-archived@example.com', '2030-01-02', now());

insert into public.appointments (patient_id, start_at, end_at, status)
values ('7c130000-0000-4000-8000-000000000010', '2030-02-01T09:00:00Z', '2030-02-01T09:30:00Z', 'completed'),
       ('7c130000-0000-4000-8000-000000000010', '2030-02-02T09:00:00Z', '2030-02-02T09:30:00Z', 'cancelled');
insert into public.appointments (patient_id, start_at, end_at, status)
select '7c130000-0000-4000-8000-000000000010',
  '2030-02-02T10:00:00Z'::timestamptz + n * interval '1 hour',
  '2030-02-02T10:30:00Z'::timestamptz + n * interval '1 hour', 'scheduled'
from generate_series(1, 7) n;

insert into public.access_requests (clinic_id, email, full_name, requested_at)
select '00000000-0000-0000-0000-000000000001', 'phase10-request-' || n || '@example.com',
  'Phase 10 Request ' || n, '2030-01-01'::timestamptz + n * interval '1 hour'
from generate_series(1, 4) n;

set local role authenticated;
set local request.jwt.claims = '{"sub":"7c130000-0000-4000-8000-000000000001","role":"authenticated"}';
select public.get_dashboard_snapshot('2030-02-01', '2030-02-02', '2030-02-09', '2030-01-01', true) as snapshot \gset

select is(:'snapshot'::jsonb #>> '{todayRows,0,status}', 'completed', 'today includes completed appointments');
select is(jsonb_array_length(:'snapshot'::jsonb -> 'upcomingRows'), 5, 'upcoming rows are capped before transfer');
select is((:'snapshot'::jsonb ->> 'upcomingCount')::integer, 7, 'upcoming count covers every scheduled row');
select is(:'snapshot'::jsonb ->> 'registeredThisWeek', '1', 'archived patients are excluded from registration counts');
select is(:'snapshot'::jsonb -> 'pendingAccess', 'null'::jsonb, 'staff cannot request the administrative portion');

set local request.jwt.claims = '{"sub":"7c130000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(jsonb_array_length(public.get_dashboard_snapshot('2030-02-01', '2030-02-02', '2030-02-09', '2030-01-01', true) -> 'pendingAccess'),
  3, 'administrators receive up to three pending requests');

select * from finish();
rollback;
