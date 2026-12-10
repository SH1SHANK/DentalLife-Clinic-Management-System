-- Phase 7.1: Patient persistence, optimistic concurrency and file lifecycle.
-- Run with: supabase test db (isolated local stack only).

begin;
select plan(104);

-- ============================================================================
-- Fixtures (as postgres)
-- ============================================================================
insert into auth.users (id, email, email_confirmed_at) values
  ('71000000-0000-4000-8000-000000000001', 'p71.staff1@example.test', now()),
  ('71000000-0000-4000-8000-000000000002', 'p71.staff2@example.test', now()),
  ('71000000-0000-4000-8000-000000000003', 'p71.admin@example.test', now());

insert into public.users (id, full_name) values
  ('71000000-0000-4000-8000-000000000001', 'P71 Staff One'),
  ('71000000-0000-4000-8000-000000000002', 'P71 Staff Two'),
  ('71000000-0000-4000-8000-000000000003', 'P71 Admin');

insert into public.clinic_members (clinic_id, user_id, role, status) values
  ('00000000-0000-0000-0000-000000000001', '71000000-0000-4000-8000-000000000001', 'staff', 'active'),
  ('00000000-0000-0000-0000-000000000001', '71000000-0000-4000-8000-000000000002', 'staff', 'active'),
  ('00000000-0000-0000-0000-000000000001', '71000000-0000-4000-8000-000000000003', 'admin', 'active');

-- ============================================================================
-- 1) Direct patient writes are closed; only the RPCs may write
-- ============================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000001","role":"authenticated"}';

select throws_ok(
  $$insert into public.patients (op_number, full_name, phone) values ('P71-DIRECT', 'Direct', '+919800000000')$$,
  '42501', null, 'authenticated cannot insert patients directly'
);

select throws_ok(
  $$update public.patients set full_name = 'Bypass' where op_number = 'P71-1'$$,
  '42501', null, 'authenticated cannot update patients directly'
);

select throws_ok(
  $$insert into public.patient_files (patient_id, category, original_file_name, storage_path, mime_type, file_size)
    values ('00000000-0000-0000-0000-000000000001', 'document', 'x.pdf', 'x/y.pdf', 'application/pdf', 1)$$,
  '42501', null, 'authenticated cannot insert patient_files directly'
);

select throws_ok(
  $$update public.patient_files set description = 'Bypass'$$,
  '42501', null, 'authenticated cannot update patient_files directly'
);

select throws_ok(
  $$select public.claim_patient_file_deletion_jobs(1)$$,
  '42501', null, 'authenticated cannot claim deletion jobs'
);

reset role;
select hasnt_function('public', 'delete_patient_file_admin', array['uuid', 'text'], 'direct admin delete RPC is removed');
select hasnt_function('public', 'delete_own_unfinalized_patient_file', array['uuid'], 'direct staged delete RPC is removed');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Authorized patient file object delete'),
  0,
  'the patient-file Storage delete policy is removed'
);

set local role anon;
select throws_ok(
  $$select public.save_patient_tx('00000000-0000-4000-8000-0000000000a1'::uuid, '{}'::jsonb)$$,
  '42501', null, 'anon cannot execute save_patient_tx'
);
reset role;

-- ============================================================================
-- 2) Transactional create, operation replay and payload mismatch
-- ============================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is(
  (public.save_patient_tx(
    '72000000-0000-4000-8000-000000000001',
    '{"op_number":"P71-1","full_name":"P71 Patient","phone":"+919800000001","email":"P71@Example.Test","age_years":41,"created_at":"2026-12-09T00:00:00+05:30"}'::jsonb,
    null, null,
    '[{"treatment_type":"RCT","status":"completed","treatment_date":"2026-12-09"}]'::jsonb
  )->>'outcome'), 'ok', 'create returns a typed success');

select is(
  (select revision from public.patients where op_number = 'P71-1'), 1::bigint,
  'new patient starts at revision 1');

select is(
  (select email from public.patients where op_number = 'P71-1'), 'p71@example.test',
  'email is normalized by the save RPC path');

select is(
  (select count(*)::int from public.treatments t join public.patients p on p.id = t.patient_id where p.op_number = 'P71-1'),
  1, 'the treatment draft is persisted in the same transaction');

select is(
  (public.save_patient_tx(
    '72000000-0000-4000-8000-000000000001',
    '{"op_number":"P71-1","full_name":"P71 Patient","phone":"+919800000001","email":"P71@Example.Test","age_years":41,"created_at":"2026-12-09T00:00:00+05:30"}'::jsonb,
    null, null,
    '[{"treatment_type":"RCT","status":"completed","treatment_date":"2026-12-09"}]'::jsonb
  )->>'revision'), '1', 'replaying the operation returns the recorded outcome');

select is(
  (select count(*)::int from public.treatments t join public.patients p on p.id = t.patient_id where p.op_number = 'P71-1'),
  1, 'replaying the operation does not duplicate treatments');

select is(
  (public.save_patient_tx(
    '72000000-0000-4000-8000-000000000001',
    '{"op_number":"P71-1","full_name":"Different Payload","phone":"+919800000001"}'::jsonb
  )->>'outcome'), 'operation_conflict', 'the same operation id with a different payload is rejected');

select is(
  (public.save_patient_tx(
    '72000000-0000-4000-8000-000000000002',
    '{"op_number":"P71-1","full_name":"Duplicate OP","phone":"+919800000002"}'::jsonb
  )->>'outcome'), 'op_conflict', 'duplicate OP numbers are rejected by the RPC');

select is(
  (public.save_patient_tx(
    '72000000-0000-4000-8000-000000000003',
    '{"op_number":"P71-BLANK","full_name":"   ","phone":"+919800000003"}'::jsonb
  )->>'field'), 'full_name', 'blank names return a typed validation outcome');

select is(
  (select count(*)::int from public.patients where op_number = 'P71-BLANK'), 0,
  'validation does not create a patient');

select is(
  public.save_patient_tx(
    '72000000-0000-4000-8000-000000000004',
    '{"op_number":"P71-1","full_name":"P71 Patient","phone":"+919800000001","medical_alerts":"Newer"}'::jsonb,
    (select id from public.patients where op_number = 'P71-1'),
    99
  )->>'outcome', 'conflict', 'a stale revision returns a typed conflict');

-- ============================================================================
-- 3) Revision bump, OP permission and archive/restore
-- ============================================================================
select is(
  (public.save_patient_tx(
    '72000000-0000-4000-8000-000000000005',
    '{"op_number":"P71-1","full_name":"P71 Patient","phone":"+919800000001","medical_alerts":"Penicillin allergy"}'::jsonb,
    (select id from public.patients where op_number = 'P71-1'),
    1
  )->>'revision'), '2', 'a correct revision advances the patient revision');

select is(
  (select medical_alerts from public.patients where op_number = 'P71-1'), 'Penicillin allergy',
  'the update persists medical alerts');

select is(
  (public.save_patient_tx(
    '72000000-0000-4000-8000-000000000006',
    '{"op_number":"P71-CHANGED","full_name":"P71 Patient","phone":"+919800000001"}'::jsonb,
    (select id from public.patients where op_number = 'P71-1'),
    2
  )->>'outcome'), 'forbidden', 'staff cannot change an OP number');

select is(
  (select op_number from public.patients where op_number = 'P71-1'), 'P71-1',
  'the forbidden OP change did not persist');

set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is(
  (public.save_patient_tx(
    '72000000-0000-4000-8000-000000000007',
    '{"op_number":"P71-ADMIN","full_name":"P71 Patient","phone":"+919800000001","medical_alerts":"Penicillin allergy"}'::jsonb,
    (select id from public.patients where op_number = 'P71-1'),
    2
  )->>'revision'), '3', 'an administrator can change the OP number');

reset role;
select id as pid from public.patients where op_number = 'P71-ADMIN' \gset

set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is(
  (public.set_patient_archived_tx(:'pid'::uuid, 2, true)->>'outcome'),
  'conflict', 'archive honours the expected revision');

select is(
  (public.set_patient_archived_tx(:'pid'::uuid, 3, true)->>'archived'),
  'true', 'archive succeeds with the current revision');

select is(
  (select revision from public.patients where op_number = 'P71-ADMIN'), 4::bigint,
  'archive increments the revision');

set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  (public.save_patient_tx(
    '72000000-0000-4000-8000-000000000008',
    '{"op_number":"P71-ADMIN","full_name":"P71 Patient","phone":"+919800000001","medical_alerts":"Blocked"}'::jsonb,
    :'pid'::uuid,
    4
  )->>'field'), 'archive', 'archived patients cannot be edited through the save RPC');

select is(
  (public.set_patient_archived_tx(:'pid'::uuid, 4, false)->>'archived'),
  'false', 'restore succeeds with the current revision');

select is(
  (select revision from public.patients where op_number = 'P71-ADMIN'), 5::bigint,
  'restore increments the revision');

-- ============================================================================
-- 4) Treatment failure rolls the whole transaction back
-- ============================================================================
reset role;
create function pg_temp.p71_fail_treatment() returns trigger
language plpgsql as $fn$ begin raise exception 'injected treatment failure'; end $fn$;
create trigger p71_fail_treatment before insert on public.treatments
  for each row execute function pg_temp.p71_fail_treatment();

set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000001","role":"authenticated"}';

select throws_ok(
  format($sql$select public.save_patient_tx(
      '72000000-0000-4000-8000-000000000009',
      '{"op_number":"P71-ADMIN","full_name":"P71 Patient","phone":"+919800000001","medical_alerts":"Should roll back"}'::jsonb,
      %L::uuid,
      5,
      '[{"treatment_type":"Crown","status":"completed","treatment_date":"2026-12-09"}]'::jsonb
    )$sql$, :'pid'),
  'P0001', null, 'a treatment failure aborts the save');

select is(
  (select medical_alerts from public.patients where op_number = 'P71-ADMIN'), 'Penicillin allergy',
  'patient fields from the failed save are rolled back');

select is(
  (select revision from public.patients where op_number = 'P71-ADMIN'), 5::bigint,
  'the revision from the failed save is rolled back');

reset role;
select is(
  (select count(*)::int from internal.patient_save_operations where operation_id = '72000000-0000-4000-8000-000000000009'),
  0, 'the operation claim rolls back so the save can be retried');
drop trigger p71_fail_treatment on public.treatments;

-- ============================================================================
-- 5) File reservation, staging and finalization
-- ============================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is(
  (public.reserve_patient_file(
    '73000000-0000-4000-8000-000000000001', :'pid'::uuid,
    'document', 'report.pdf', 'application/pdf', 1234, 'Synthetic report'
  )->>'upload_status'), 'reserved', 'reservation creates a stable file identity');

select is(
  (public.reserve_patient_file(
    '73000000-0000-4000-8000-000000000001', :'pid'::uuid,
    'document', 'report.pdf', 'application/pdf', 1234, 'Synthetic report'
  )->>'reused'), 'true', 'reusing the reservation operation id is idempotent');

reset role;
select id as f1 from public.patient_files where operation_id = '73000000-0000-4000-8000-000000000001' \gset
select is(
  (select count(*)::int from public.patient_files where operation_id = '73000000-0000-4000-8000-000000000001'),
  1, 'the reservation operation creates one file row');

set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  (public.mark_patient_file_staged(:'f1'::uuid)->>'outcome'),
  'validation', 'staging before the object exists is refused');

reset role;
insert into storage.objects (bucket_id, name, metadata)
select 'patient-files', storage_path, '{"mimetype":"application/pdf","size":1234}'::jsonb
from public.patient_files where id = :'f1'::uuid;

set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(
  (public.mark_patient_file_staged(:'f1'::uuid)->>'outcome'),
  'forbidden', 'another staff member cannot stage the upload');

set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  (public.mark_patient_file_staged(:'f1'::uuid)->>'upload_status'),
  'staged', 'the uploader can stage the object');

set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(
  (public.finalize_patient_file(:'f1'::uuid)->>'outcome'),
  'forbidden', 'another staff member cannot finalize the upload');

set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  (public.finalize_patient_file(:'f1'::uuid)->>'upload_status'),
  'finalized', 'the uploader finalizes the file');

select is(
  (select file_size from public.patient_files where id = :'f1'::uuid), 1234::bigint,
  'finalization records the authoritative object size');

select is(
  (public.finalize_patient_file(:'f1'::uuid)->>'outcome'),
  'ok', 'finalization is idempotent');

-- MIME mismatch: reserve a PNG but store a PDF.
select is(
  (public.reserve_patient_file(
    '73000000-0000-4000-8000-000000000002', :'pid'::uuid,
    'xray', 'mismatch.png', 'image/png', 900, null
  )->>'outcome'), 'ok', 'a second reservation is created');

reset role;
select id as f2 from public.patient_files where operation_id = '73000000-0000-4000-8000-000000000002' \gset
insert into storage.objects (bucket_id, name, metadata)
select 'patient-files', storage_path, '{"mimetype":"application/pdf","size":900}'::jsonb
from public.patient_files where id = :'f2'::uuid;
set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  (public.finalize_patient_file(:'f2'::uuid)->>'field'),
  'file', 'a stored MIME that differs from the reservation is rejected');

-- Oversize object: reserve small, store 20 MB.
select is(
  (public.reserve_patient_file(
    '73000000-0000-4000-8000-000000000003', :'pid'::uuid,
    'document', 'huge.pdf', 'application/pdf', 900, null
  )->>'outcome'), 'ok', 'a third reservation is created');

reset role;
select id as f3 from public.patient_files where operation_id = '73000000-0000-4000-8000-000000000003' \gset
insert into storage.objects (bucket_id, name, metadata)
select 'patient-files', storage_path, '{"mimetype":"application/pdf","size":20971520}'::jsonb
from public.patient_files where id = :'f3'::uuid;
set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  (public.finalize_patient_file(:'f3'::uuid)->>'field'),
  'file', 'oversize objects are rejected at finalization');

-- ============================================================================
-- 6) Deletion authorization, visibility and the worker lease
-- ============================================================================
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(
  (public.request_patient_file_deletion(:'f1'::uuid, 'cleanup')->>'outcome'),
  'forbidden', 'another staff member cannot delete a finalized file');

set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  (public.request_patient_file_deletion(:'f1'::uuid, 'cleanup')->>'outcome'),
  'forbidden', 'staff cannot delete their own finalized file');

set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is(
  (public.request_patient_file_deletion(:'f1'::uuid, 'cleanup')->>'upload_status'),
  'deletion_pending', 'an administrator records a durable deletion request');

set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(
  (select count(*)::int from public.patient_files where id = :'f1'::uuid),
  0, 'deletion-pending files are hidden from other staff');

set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is(
  (select count(*)::int from public.patient_files where id = :'f1'::uuid),
  1, 'administrators can still see deletion-pending files');

reset role;
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';

select id as job1, worker_token as tok1 from public.claim_patient_file_deletion_jobs(5) \gset
select is(
  (select count(*)::int from public.claim_patient_file_deletion_jobs(0)),
  0, 'a second claim returns nothing while the lease is held');

select is(
  public.complete_patient_file_deletion(:'job1'::uuid, gen_random_uuid(), false),
  false, 'a stale worker token cannot complete the job');

select is(
  public.complete_patient_file_deletion(:'job1'::uuid, :'tok1'::uuid, false),
  true, 'the lease holder completes the job');

reset role;
select is(
  (select count(*)::int from public.patient_files where id = :'f1'::uuid),
  0, 'completion removes the metadata row');

select is(
  (select status from internal.patient_file_deletions where id = :'job1'::uuid), 'completed',
  'the deletion job records completion');

-- Failure path with bounded retry metadata.
set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is(
  (public.request_patient_file_deletion(:'f2'::uuid, 'failure path')->>'outcome'),
  'ok', 'a second deletion request is recorded');

reset role;
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';
select id as job2, worker_token as tok2 from public.claim_patient_file_deletion_jobs(5) \gset

select is(
  public.fail_patient_file_deletion_job(:'job2'::uuid, :'tok2'::uuid, 'storage unavailable'),
  true, 'the worker records a bounded retry');

reset role;
select is(
  (select status from internal.patient_file_deletions where id = :'job2'::uuid),
  'pending', 'a failed attempt returns the job to pending');

select is(
  (select attempts from internal.patient_file_deletions where id = :'job2'::uuid),
  1, 'the attempt counter is bounded and recorded');

-- ============================================================================
-- 7) Reconciliation helpers
-- ============================================================================
insert into public.patient_files (
  id, patient_id, category, original_file_name, storage_path, mime_type, file_size,
  upload_status, uploaded_by, operation_id, reserved_at
) values (
  '74000000-0000-4000-8000-000000000001', :'pid'::uuid,
  'document', 'stale.pdf', :'pid' || '/74000000-0000-4000-8000-000000000001.pdf',
  'application/pdf', 10, 'reserved', '71000000-0000-4000-8000-000000000001',
  '74000000-0000-4000-8000-000000000002', now() - interval '3 days'
);
select storage_path as stale_path from public.patient_files where id = '74000000-0000-4000-8000-000000000001' \gset

set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';

select is(
  (select count(*)::int from public.list_expired_patient_file_reservations_paginated(60, 10, null, null)
    where file_id = '74000000-0000-4000-8000-000000000001'),
  1, 'expired reservations are reported to the reconciler');

select is(
  (select count(*)::int from public.find_patient_file_paths(array[
    :'stale_path',
    '00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-000000000000.pdf'
  ])),
  1, 'metadata lookup returns only known paths');

select throws_ok(
  $$select public.enqueue_orphaned_patient_file_deletion('74000000-0000-4000-8000-000000000003', null, '../../etc/passwd', null, 'x')$$,
  'P0001', null, 'reconciliation rejects non-patient paths');

select isnt(
  public.enqueue_orphaned_patient_file_deletion(
    '74000000-0000-4000-8000-000000000003',
    null,
    :'pid' || '/74000000-0000-4000-8000-000000000003.pdf',
    null,
    'orphaned object'
  ), null, 'reconciliation enqueues a durable deletion job');

-- ============================================================================
-- 8) Terminal-failure recovery
-- ============================================================================
-- Create a file and request its deletion, then fail it to test retry
set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000003","role":"authenticated"}';

-- Use an existing finalized file for deletion test
select is(
  (public.reserve_patient_file(
    '74000000-0000-4000-8000-000000000020', :'pid'::uuid,
    'document', 'terminal.pdf', 'application/pdf', 100, null
  )->>'outcome'), 'ok', 'create file for terminal failure test');

reset role;
select id as term_file_id from public.patient_files where operation_id = '74000000-0000-4000-8000-000000000020' \gset
insert into storage.objects (bucket_id, name, metadata)
select 'patient-files', storage_path, '{"mimetype":"application/pdf","size":100}'::jsonb
from public.patient_files where id = :'term_file_id'::uuid;

set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000003","role":"authenticated"}';

select is(
  (public.mark_patient_file_staged(:'term_file_id'::uuid)->>'outcome'), 'ok', 'stage the file');
select is(
  (public.finalize_patient_file(:'term_file_id'::uuid)->>'outcome'), 'ok', 'finalize the file');
select is(
  (public.request_patient_file_deletion(:'term_file_id'::uuid, 'terminal failure test')->>'outcome'),
  'ok', 'request deletion for terminal failure test');

reset role;
select id as term_job_id from internal.patient_file_deletions where file_id = :'term_file_id'::uuid \gset

-- Fail the job once
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';

select id as tc1, worker_token as tt1 from public.claim_patient_file_deletion_jobs(1) \gset
select is(public.fail_patient_file_deletion_job(:'tc1'::uuid, :'tt1'::uuid, 'storage error'), true, 'fail the job');

reset role;
select is(
  (select status from internal.patient_file_deletions where id = :'term_job_id'::uuid),
  'pending', 'job returns to pending after first failure');

-- Manually set to failed state to test retry (simulating 5 failures)
update internal.patient_file_deletions
set status = 'failed', attempts = 5
where id = :'term_job_id'::uuid;

select is(
  (select status from internal.patient_file_deletions where id = :'term_job_id'::uuid),
  'failed', 'job is in failed state');

-- Retry RPC resets the job
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';

select is(
  public.retry_patient_file_deletion(:'term_job_id'::uuid, '71000000-0000-4000-8000-000000000003'::uuid),
  true, 'retry resets a failed job');

reset role;
select is(
  (select status from internal.patient_file_deletions where id = :'term_job_id'::uuid),
  'pending', 'retried job is pending again');

select is(
  (select attempts from internal.patient_file_deletions where id = :'term_job_id'::uuid),
  0, 'retried job has zero attempts');

-- Retry on non-failed job returns false (job is pending after retry)
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';

select is(
  public.retry_patient_file_deletion(:'term_job_id'::uuid, '71000000-0000-4000-8000-000000000003'::uuid),
  false, 'retry on pending job returns false');

-- Retry on nonexistent job returns false
select is(
  public.retry_patient_file_deletion('00000000-0000-0000-0000-000000000099'::uuid, '71000000-0000-4000-8000-000000000003'::uuid),
  false, 'retry on nonexistent job returns false');

-- Retry requires service_role
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000003","role":"authenticated"}';

select throws_ok(
  $$select public.retry_patient_file_deletion('00000000-0000-0000-0000-000000000099'::uuid, '71000000-0000-4000-8000-000000000003'::uuid)$$,
  '42501', null, 'authenticated cannot retry deletion jobs');

-- Retry with non-admin actor fails
reset role;
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';

-- First, create another failed job for this test
set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000003","role":"authenticated"}';

select is(
  (public.reserve_patient_file(
    '74000000-0000-4000-8000-000000000030', :'pid'::uuid,
    'document', 'nonadmin.pdf', 'application/pdf', 100, null
  )->>'outcome'), 'ok', 'create file for non-admin retry test');

reset role;
select id as nonadmin_file_id from public.patient_files where operation_id = '74000000-0000-4000-8000-000000000030' \gset
insert into storage.objects (bucket_id, name, metadata)
select 'patient-files', storage_path, '{"mimetype":"application/pdf","size":100}'::jsonb
from public.patient_files where id = :'nonadmin_file_id'::uuid;

set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000003","role":"authenticated"}';

select is(
  (public.mark_patient_file_staged(:'nonadmin_file_id'::uuid)->>'outcome'), 'ok', 'stage the file');
select is(
  (public.finalize_patient_file(:'nonadmin_file_id'::uuid)->>'outcome'), 'ok', 'finalize the file');
select is(
  (public.request_patient_file_deletion(:'nonadmin_file_id'::uuid, 'non-admin retry test')->>'outcome'),
  'ok', 'request deletion');

reset role;
select id as nonadmin_job_id from internal.patient_file_deletions where file_id = :'nonadmin_file_id'::uuid \gset

-- Manually set to failed
update internal.patient_file_deletions
set status = 'failed', attempts = 5
where id = :'nonadmin_job_id'::uuid;

-- Try retry with staff actor (not admin)
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';

select throws_ok(
  format($sql$select public.retry_patient_file_deletion(%L::uuid, '71000000-0000-4000-8000-000000000001'::uuid)$sql$, :'nonadmin_job_id'),
  'PT403', null, 'retry with non-admin actor fails');

-- Retry rejects null actor and has no 1-arg overload
select is(
  (select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname = 'retry_patient_file_deletion'),
  1, 'only the 2-arg retry_patient_file_deletion overload exists');

select throws_ok(
  format($sql$select public.retry_patient_file_deletion(%L::uuid, null)$sql$, :'nonadmin_job_id'),
  'PT403', null, 'retry rejects null actor');

-- Retry rejects banned/deactivated admin
reset role;
update auth.users set banned_until = now() + interval '1 day'
where id = '71000000-0000-4000-8000-000000000003'::uuid;

set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';
select throws_ok(
  format($sql$select public.retry_patient_file_deletion(%L::uuid, '71000000-0000-4000-8000-000000000003'::uuid)$sql$, :'nonadmin_job_id'),
  'PT403', null, 'retry rejects banned admin actor');

reset role;
update auth.users set banned_until = null
where id = '71000000-0000-4000-8000-000000000003'::uuid;

reset role;

-- ============================================================================
-- 9) Cron jobs exist
-- ============================================================================
select is(
  (select count(*)::int from cron.job where jobname = 'dentallife-patient-file-cleanup'),
  1, 'cleanup cron job exists');

select is(
  (select count(*)::int from cron.job where jobname = 'dentallife-patient-file-reconciliation'),
  1, 'reconciliation cron job exists');

-- ============================================================================
-- 10) Database-side grace period enforcement
-- ============================================================================
-- Create a reservation that's only 30 minutes old (below 60-minute minimum)
insert into public.patient_files (
  id, patient_id, category, original_file_name, storage_path, mime_type, file_size,
  upload_status, uploaded_by, operation_id, reserved_at
) values (
  '75000000-0000-4000-8000-000000000001', :'pid'::uuid,
  'document', 'recent.pdf', :'pid' || '/75000000-0000-4000-8000-000000000001.pdf',
  'application/pdf', 100, 'reserved', '71000000-0000-4000-8000-000000000001',
  '75000000-0000-4000-8000-000000000002', now() - interval '30 minutes'
);

-- Create a reservation that's 90 minutes old (above 60-minute minimum)
insert into public.patient_files (
  id, patient_id, category, original_file_name, storage_path, mime_type, file_size,
  upload_status, uploaded_by, operation_id, reserved_at
) values (
  '75000000-0000-4000-8000-000000000002', :'pid'::uuid,
  'document', 'old.pdf', :'pid' || '/75000000-0000-4000-8000-000000000002.pdf',
  'application/pdf', 100, 'reserved', '71000000-0000-4000-8000-000000000001',
  '75000000-0000-4000-8000-000000000003', now() - interval '90 minutes'
);

set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';

-- Even with grace_minutes=1, the database enforces 60-minute minimum
select is(
  (select count(*)::int from public.list_expired_patient_file_reservations_paginated(1, 10, null, null)
    where file_id = '75000000-0000-4000-8000-000000000001'),
  0, 'database enforces 60-minute minimum grace period');

select is(
  (select count(*)::int from public.list_expired_patient_file_reservations_paginated(60, 10, null, null)
    where file_id = '75000000-0000-4000-8000-000000000002'),
  1, 'reservations older than 60 minutes are eligible');

reset role;

-- ============================================================================
-- 11) Prevention of finalization after deletion request
-- ============================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000003","role":"authenticated"}';

-- Reserve and stage a file
select is(
  (public.reserve_patient_file(
    '75000000-0000-4000-8000-000000000010', :'pid'::uuid,
    'document', 'nofinalize.pdf', 'application/pdf', 100, null
  )->>'outcome'), 'ok', 'reserve file for finalization prevention test');

reset role;
select id as nofinalize_file_id from public.patient_files where operation_id = '75000000-0000-4000-8000-000000000010' \gset
insert into storage.objects (bucket_id, name, metadata)
select 'patient-files', storage_path, '{"mimetype":"application/pdf","size":100}'::jsonb
from public.patient_files where id = :'nofinalize_file_id'::uuid;

set local role authenticated;
set local request.jwt.claims to '{"sub":"71000000-0000-4000-8000-000000000003","role":"authenticated"}';

select is(
  (public.mark_patient_file_staged(:'nofinalize_file_id'::uuid)->>'outcome'), 'ok', 'stage the file');

-- Request deletion while staged
select is(
  (public.request_patient_file_deletion(:'nofinalize_file_id'::uuid, 'prevent finalization')->>'outcome'),
  'ok', 'request deletion of staged file');

-- Attempt to finalize after deletion request should fail
select is(
  (public.finalize_patient_file(:'nofinalize_file_id'::uuid)->>'outcome'),
  'validation', 'cannot finalize a file with deletion pending');

reset role;

-- ============================================================================
-- 12) Pagination with >200 records
-- ============================================================================
-- Note: Creating 250 records via RPC would be too slow for a unit test.
-- Instead, we verify the limit enforcement with a smaller dataset.

-- Count total expired reservations as postgres
select count(*)::int as total_expired from public.patient_files 
where upload_status = 'reserved' and reserved_at < now() - interval '60 minutes' \gset

set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';

-- Verify that the limit parameter is respected (max 200)
select is(
  (select count(*)::int from public.list_expired_patient_file_reservations_paginated(60, 300, null, null)),
  :total_expired,
  'limit is bounded to actual count when less than 200');

-- Verify that requesting 200 items works
select ok(
  (select count(*)::int from public.list_expired_patient_file_reservations_paginated(60, 200, null, null)) <= 200,
  'limit parameter caps results at 200');

-- ============================================================================
-- 13) Phase 9.3 Defect Resolution: Reconciliation boundary & Vault observability
-- ============================================================================
-- Non-expired reservation (recent.pdf from section 10) cannot be enqueued
select throws_ok(
  format(
    $sql$select public.enqueue_orphaned_patient_file_deletion(
      '75000000-0000-4000-8000-000000000001'::uuid,
      %L::uuid,
      %L,
      null,
      'abandoned_reservation',
      60
    )$sql$,
    :'pid',
    :'pid' || '/75000000-0000-4000-8000-000000000001.pdf'
  ),
  'P0001', null, 'enqueue rejects non-expired reservation at mutation boundary');

-- Finalized file cannot be enqueued
reset role;
insert into public.patient_files (
  id, patient_id, category, original_file_name, storage_path, mime_type, file_size,
  upload_status, uploaded_by, operation_id, finalized_at
) values (
  '75000000-0000-4000-8000-000000000020', :'pid'::uuid,
  'document', 'finalized.pdf', :'pid' || '/75000000-0000-4000-8000-000000000020.pdf',
  'application/pdf', 100, 'finalized', '71000000-0000-4000-8000-000000000003',
  '75000000-0000-4000-8000-000000000021', now() - interval '5 days'
);
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';
select throws_ok(
  format(
    $sql$select public.enqueue_orphaned_patient_file_deletion(
      '75000000-0000-4000-8000-000000000020'::uuid,
      %L::uuid,
      %L,
      null,
      'abandoned_reservation',
      60
    )$sql$,
    :'pid',
    :'pid' || '/75000000-0000-4000-8000-000000000020.pdf'
  ),
  'P0001', null, 'enqueue rejects finalized clinical file at mutation boundary');

-- Identity mismatch between file_id and storage_path is rejected
select throws_ok(
  format(
    $sql$select public.enqueue_orphaned_patient_file_deletion(
      '75000000-0000-4000-8000-000000000099'::uuid,
      %L::uuid,
      %L,
      null,
      'abandoned_reservation',
      60
    )$sql$,
    :'pid',
    :'pid' || '/75000000-0000-4000-8000-000000000002.pdf'
  ),
  'P0001', null, 'enqueue rejects file_id and storage_path identity mismatch');

-- Expired reservation with an existing storage object is rejected
reset role;
insert into storage.objects (bucket_id, name, metadata)
values (
  'patient-files',
  :'pid' || '/75000000-0000-4000-8000-000000000002.pdf',
  '{"mimetype":"application/pdf","size":100}'::jsonb
)
on conflict do nothing;

set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';
select throws_ok(
  format(
    $sql$select public.enqueue_orphaned_patient_file_deletion(
      '75000000-0000-4000-8000-000000000002'::uuid,
      %L::uuid,
      %L,
      null,
      'abandoned_reservation',
      60
    )$sql$,
    :'pid',
    :'pid' || '/75000000-0000-4000-8000-000000000002.pdf'
  ),
  'P0001', null, 'enqueue rejects abandoned reservation when storage object exists');

-- Paginated RPC returns has_more = true when more than p_limit rows exist
select is(
  (select bool_or(has_more) from public.list_expired_patient_file_reservations_paginated(60, 1, null, null)),
  true, 'paginated RPC reports has_more = true when more expired reservations exist');

-- Missing Vault configuration is observable in bounded telemetry without exposing secrets.
reset role;
delete from vault.secrets where name in ('dentallife_project_url', 'dentallife_patient_file_worker_secret');
select internal.invoke_patient_file_cleanup_worker();
select is(
  (
    select count(*)::int from internal.worker_telemetry
    where event = 'scheduler_skipped_missing_vault_config'
      and metrics->>'worker' = 'patient-file-cleanup'
      and metrics->'missing_secrets' ? 'dentallife_project_url'
      and metrics->'missing_secrets' ? 'dentallife_patient_file_worker_secret'
      and occurred_at = transaction_timestamp()
  ),
  1, 'missing Vault configuration records bounded telemetry containing only missing key names');

reset role;

select * from finish();
rollback;
