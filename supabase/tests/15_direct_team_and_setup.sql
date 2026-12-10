begin;
select plan(7);

insert into auth.users (id, email, email_confirmed_at) values
  ('7c150000-0000-4000-8000-000000000001', 'phase10-staff@example.test', now()),
  ('7c150000-0000-4000-8000-000000000002', 'phase10-admin@example.test', now());
insert into public.users (id, full_name) values
  ('7c150000-0000-4000-8000-000000000001', 'Phase 10 Staff'),
  ('7c150000-0000-4000-8000-000000000002', 'Phase 10 Admin');
insert into public.clinic_members (clinic_id, user_id, role, status) values
  ('00000000-0000-0000-0000-000000000001', '7c150000-0000-4000-8000-000000000001', 'staff', 'active'),
  ('00000000-0000-0000-0000-000000000001', '7c150000-0000-4000-8000-000000000002', 'admin', 'active');

set local role authenticated;
set local request.jwt.claims = '{"sub":"7c150000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok('select public.get_team_directory()', 'PT403', null, 'staff cannot read the admin directory');
select is(public.complete_my_account_setup(' Setup Staff ', ' 1234 ', ' Clinician ')->>'role', 'staff',
  'account setup uses the authoritative caller role');
select is((select full_name from public.users where id = auth.uid()), 'Setup Staff',
  'account setup writes the authenticated profile');
select throws_ok($$select public.complete_my_account_setup('', null, null)$$, 'PT400', null,
  'account setup validates the name in PostgreSQL');

set local request.jwt.claims = '{"sub":"7c150000-0000-4000-8000-000000000002","role":"authenticated"}';
select ok(public.get_team_directory()->'members' @> '[{"email":"phase10-staff@example.test","role":"staff"}]'::jsonb,
  'administrator receives the current Auth email and clinic role');
select is(jsonb_typeof(public.get_team_directory()->'requests'), 'array',
  'the same read provides access requests');

reset role;
update auth.users set banned_until = now() + interval '1 hour' where id = '7c150000-0000-4000-8000-000000000002';
set local role authenticated;
select throws_ok('select public.get_team_directory()', 'PT403', null, 'banned administrators cannot reuse a token');

select * from finish();
rollback;
