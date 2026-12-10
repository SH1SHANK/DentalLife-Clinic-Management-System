begin;
select plan(8);

insert into auth.users (id, email, email_confirmed_at) values
  ('7c100000-0000-4000-8000-000000000001', 'phase10-admin@example.test', now()),
  ('7c100000-0000-4000-8000-000000000002', 'phase10-staff@example.test', now());
insert into public.users (id, full_name) values
  ('7c100000-0000-4000-8000-000000000001', 'Phase 10 Admin'),
  ('7c100000-0000-4000-8000-000000000002', 'Phase 10 Staff');
insert into public.clinic_members (clinic_id, user_id, role, status) values
  ('00000000-0000-0000-0000-000000000001', '7c100000-0000-4000-8000-000000000001', 'admin', 'active'),
  ('00000000-0000-0000-0000-000000000001', '7c100000-0000-4000-8000-000000000002', 'staff', 'active');

select ok(not has_function_privilege('anon', 'public.get_google_calendar_status()', 'execute'),
  'anonymous callers have no status RPC grant');

set local role authenticated;
set local request.jwt.claims = '{"sub":"7c100000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok('select public.get_google_calendar_status()', 'PT403', null, 'staff cannot read Calendar status');

set local request.jwt.claims = '{"sub":"7c100000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(public.get_google_calendar_status(),
  '{"connected":false,"status":"not_connected","account_email":null,"last_synced_at":null,"error":null}'::jsonb,
  'the missing connection keeps the settings response contract');

reset role;
insert into internal.google_calendar_connections
  (id, account_email, status, encrypted_refresh_token, token_iv, last_synced_at, last_error)
values (1, 'calendar@example.test', 'connected', 'synthetic-ciphertext', 'synthetic-iv', '2026-12-01T10:00:00Z', null);

set local role authenticated;
select is(public.get_google_calendar_status(),
  jsonb_build_object('connected', true, 'status', 'connected', 'account_email', 'calendar@example.test',
    'last_synced_at', '2026-12-01T10:00:00Z'::timestamptz, 'error', null),
  'connected status contains only the client fields');

reset role;
update internal.google_calendar_connections set status = 'expired', last_error = 'Reconnect required' where id = 1;
set local role authenticated;
select is(public.get_google_calendar_status() ->> 'error', 'Reconnect required', 'expired state preserves the reconnect message');
select is(public.get_google_calendar_status() -> 'connected', 'false'::jsonb, 'an expired connection is disconnected in settings');

reset role;
update auth.users set banned_until = now() + interval '1 hour' where id = '7c100000-0000-4000-8000-000000000001';
set local role authenticated;
select throws_ok('select public.get_google_calendar_status()', 'PT403', null, 'a formerly issued token cannot bypass a current ban');

reset role;
update auth.users set banned_until = null, deleted_at = now() where id = '7c100000-0000-4000-8000-000000000001';
set local role authenticated;
select throws_ok('select public.get_google_calendar_status()', 'PT403', null, 'a deleted identity cannot read Calendar status');

select * from finish();
rollback;
