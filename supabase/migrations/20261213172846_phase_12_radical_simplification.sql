-- Phase 12: Radical Backend Simplification & Cloudflare R2 Preparation
-- Forward-only migration: consolidates single-clinic staff identity, removes
-- multi-tenancy, replaces Google Calendar sync queue with invitation status,
-- prepares patient_files for Cloudflare R2, and removes worker telemetry.
-- Note: Do NOT apply to production until the updated frontend and Edge Functions
-- are deployed together in the approved cutover window.



-- ============================================================================
-- 1. Consolidate public.users + public.clinic_members -> public.staff
-- ============================================================================

create table public.staff (
  id uuid primary key references auth.users(id) on delete restrict,
  full_name text not null,
  email text not null,
  phone text,
  designation text,
  avatar_url text,
  role text not null check (role in ('super_admin', 'admin', 'staff')),
  status text not null default 'active' check (status in ('active', 'deactivated')),
  joined_at timestamptz not null default now(),
  deactivated_at timestamptz,
  deactivated_by uuid references auth.users(id) on delete set null,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.staff (
  id,
  full_name,
  email,
  phone,
  designation,
  avatar_url,
  role,
  status,
  joined_at,
  deactivated_at,
  deactivated_by,
  last_login_at,
  created_at,
  updated_at
)
select
  u.id,
  u.full_name,
  lower(au.email),
  u.phone,
  u.designation,
  u.avatar_url,
  cm.role,
  cm.status,
  coalesce(cm.joined_at, u.created_at),
  cm.deactivated_at,
  cm.deactivated_by,
  u.last_login_at,
  u.created_at,
  greatest(u.updated_at, cm.updated_at)
from public.users u
join public.clinic_members cm on cm.user_id = u.id
join auth.users au on au.id = u.id
on conflict (id) do nothing;

alter table public.staff enable row level security;

do $$
begin
 if (select count(*) from public.staff) <> (select count(*) from public.clinic_members)
    or exists(select 1 from internal.staff_provisioning where completed_user_id is null)
    or exists(select 1 from internal.patient_file_deletions where completed_at is null)
 then raise exception 'Resolve outstanding staff or deletion records first'; end if;
end $$;
create unique index staff_email_idx on public.staff(lower(email));
create trigger staff_updated before update on public.staff for each row execute function public.set_updated_at();

create function internal.staff_role() returns text language sql stable security definer set search_path='' as $$
 select s.role from public.staff s join auth.users u on u.id=s.id
 where s.id=auth.uid() and s.status='active' and u.deleted_at is null
 and (u.banned_until is null or u.banned_until<=now())
$$;
grant usage on schema internal to authenticated;
grant execute on function internal.staff_role() to authenticated;

create function internal.update_staff_email() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.staff set email=lower(new.email) where id=new.id;
 return new;
end $$;
create trigger staff_email_changed after update of email on auth.users for each row
 when (new.email is distinct from old.email) execute function internal.update_staff_email();

create function public.change_staff(p_target_id uuid,p_action text) returns void
language plpgsql security definer set search_path='' as $$
declare actor text; target public.staff;
begin
 perform pg_advisory_xact_lock(12101);
 actor:=internal.staff_role();
 select * into target from public.staff where id=p_target_id for update;
 if actor is null or actor='staff' or not found or target.id=auth.uid() or target.role='super_admin'
 or (actor='admin' and target.role<>'staff') then raise insufficient_privilege; end if;
 if p_action in ('deactivate','reactivate') then
   update public.staff set status=case when p_action='deactivate' then 'deactivated' else 'active' end,
    deactivated_at=case when p_action='deactivate' then now() end,
    deactivated_by=case when p_action='deactivate' then auth.uid() end where id=p_target_id;
 elsif actor='super_admin' and p_action in ('promote_to_admin','demote_to_staff') then
   update public.staff set role=case when p_action='promote_to_admin' then 'admin' else 'staff' end where id=p_target_id;
 else raise insufficient_privilege; end if;
 perform internal.log_audit_event(auth.uid(),actor,p_action,'staff',target.id::text);
end $$;

create function public.get_team_directory() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('members',coalesce((select jsonb_agg(s order by s.created_at) from public.staff s),'[]'),
 'requests',coalesce((select jsonb_agg(r order by r.requested_at desc) from
 (select * from public.access_requests order by requested_at desc limit 200) r),'[]'))
 where internal.staff_role() in ('admin','super_admin')
$$;

create function public.reject_access_request(p_request_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.access_requests set status='rejected',reviewed_by=auth.uid(),reviewed_at=now()
 where id=p_request_id and status='pending' and internal.staff_role() in ('admin','super_admin');
 if not found then raise exception 'Request unavailable. Refresh the team list.'; end if;
 perform internal.log_audit_event(auth.uid(),internal.staff_role(),'rejected','access_requests',p_request_id::text);
end $$;

-- Only a verified Auth identity or an Auth invitation may be linked. Recheck
-- both actor and request after the external invitation, under the same lock.
create function public.authorize_staff(p_actor uuid,p_email text,p_name text,p_designation text,p_request uuid default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor text; target uuid; req public.access_requests;
begin
 perform internal.assert_service_role();
 perform pg_advisory_xact_lock(12101);
 select role into actor from public.staff where id=p_actor and status='active' and role in ('admin','super_admin');
 if not found then raise insufficient_privilege; end if;
 if p_request is not null then
   select * into req from public.access_requests where id=p_request and lower(email)=lower(p_email) for update;
   if not found or req.status='rejected' then raise exception 'Request unavailable'; end if;
   if req.status='approved' then return true; end if;
   p_name:=req.full_name; p_designation:=req.designation;
 end if;
 select id into target from auth.users where lower(email)=lower(p_email) and deleted_at is null
 and (email_confirmed_at is not null or invited_at is not null) and (banned_until is null or banned_until<=now()) for share;
 if not found then return false; end if;
 if exists(select from public.staff where id=target and status='deactivated') then raise exception 'Account deactivated'; end if;
 insert into public.staff(id,email,full_name,designation,role) values(target,lower(p_email),btrim(p_name),p_designation,'staff')
 on conflict(id) do nothing;
 update public.access_requests set status='approved',reviewed_by=p_actor,reviewed_at=now(),approved_user_id=target
 where lower(email)=lower(p_email) and status='pending';
 perform internal.log_audit_event(p_actor,actor,'authorized','staff',target::text);
 return true;
end $$;

create function public.complete_my_account_setup(p_full_name text,p_phone text,p_designation text)
returns void language plpgsql security invoker set search_path='' as $$
begin
 update public.staff set full_name=btrim(p_full_name),phone=nullif(btrim(p_phone),''),designation=nullif(btrim(p_designation),'')
 where id=auth.uid();
 if not found then raise insufficient_privilege; end if;
end $$;

create or replace function public.record_login_activity() returns void language sql security definer set search_path='' as $$
 update public.staff set last_login_at=now() where id=auth.uid() and status='active'
 and (last_login_at is null or last_login_at<now()-interval '5 minutes')
$$;
drop policy "Clinic members read patients" on public.patients;
drop policy "Clinic members insert patients" on public.patients;
drop policy "Clinic members update patients" on public.patients;
drop policy "Clinic members read appointments" on public.appointments;
drop policy "Clinic members insert appointments" on public.appointments;
drop policy "Clinic members update appointments" on public.appointments;
drop policy "Clinic members read visits" on public.visits;
drop policy "Clinic members insert visits" on public.visits;
drop policy "Clinic members update visits" on public.visits;
drop policy "Clinic members read treatments" on public.treatments;
drop policy "Clinic members insert treatments" on public.treatments;
drop policy "Users can view own profile or admin views all" on public.users;
drop policy "Clinic members update treatments" on public.treatments;
drop policy "Clinic members insert patient_files" on public.patient_files;
drop policy "Admin can view access requests" on public.access_requests;
drop policy "Users can view own membership or admin views all" on public.clinic_members;
drop policy "Active clinic members can view clinic" on public.clinics;
drop policy "Active users can update own profile" on public.users;
drop policy "Clinic members can read user avatars" on storage.objects;
drop policy "Users can upload own avatar" on storage.objects;
drop policy "Users can update own avatar" on storage.objects;
drop policy "Users can delete own avatar" on storage.objects;
drop policy "Clinic members read visit_revisions" on public.visit_revisions;
drop policy "Clinic members read treatment_sessions" on public.treatment_sessions;
drop policy "Clinic members insert treatment_sessions" on public.treatment_sessions;
drop policy "Clinic members update treatment_sessions" on public.treatment_sessions;
drop policy "Clinic members read patient_files" on public.patient_files;
drop policy "Clinic members can read patient files" on storage.objects;
drop policy "Clinic members can upload patient files" on storage.objects;
drop trigger appointments_google_sync_queue on public.appointments;
drop trigger patients_email_google_sync_queue on public.patients;
drop trigger patient_files_enforce_invariants on public.patient_files;
alter table public.access_requests drop column clinic_id;
drop table public.clinic_members, public.users, public.clinics;
drop function public.prevent_admin_delete();
drop function public.enforce_clinic_member_invariants();
drop function internal.is_active_clinic_member();
drop function internal.is_clinic_admin();
drop function internal.is_super_admin();
drop function public.drop_stale_google_calendar_sync_job(uuid,uuid);
drop function public.current_clinic_access();
drop function public.list_clinic_directory();
drop function public.retry_google_calendar_sync(uuid);
drop function public.transfer_super_admin_ownership(uuid);
drop function internal.recover_super_admin(uuid);
drop function internal.enforce_user_profile_invariants();
drop function public.effective_age_years(patients);
drop function public.get_audit_logs(integer);
drop function internal.enforce_patient_file_invariants();
drop function internal.invoke_google_calendar_worker();
drop function internal.enqueue_google_calendar_sync(uuid,text);
drop function internal.queue_appointment_google_sync();
drop function internal.queue_patient_email_google_sync();
drop function public.complete_google_calendar_sync_job(uuid,uuid,uuid,bigint,text,text,text,timestamp with time zone,text);
drop function public.reschedule_google_calendar_sync_job(uuid,uuid,timestamp with time zone,text);
drop function public.fail_google_calendar_sync_job(uuid,uuid,uuid,bigint,text);
drop function public.delete_google_calendar_connection(uuid);
drop function public.has_clinic_member_email(text);
drop function public.list_clinic_directory_service();
drop function internal.bootstrap_super_admin(uuid,text);
drop function internal.staff_auth_id(text);
drop function internal.lock_administrative_clinic();
drop function internal.lock_clinic_actor(uuid,uuid,boolean);
drop function public.admin_prepare_staff(uuid,uuid,text,text,text);
drop function public.get_operational_diagnostics(uuid);
drop function public.admin_change_staff(uuid,uuid,text);
drop function public.admin_finish_staff(uuid,uuid,uuid);
drop function public.list_patient_files_for_integrity(integer);
drop function public.admin_reject_access_request(uuid,uuid,text);
drop function public.complete_account_setup_tx(uuid,text,text,text);
drop function public.find_patient_file_paths(text[]);
drop function internal.can_read_patient_file(text,uuid);
drop function internal.patient_file_extension(text);
drop function public.reserve_patient_file(uuid,uuid,text,text,text,bigint,text,uuid);
drop function internal.verify_patient_file_object(text);
drop function public.mark_patient_file_staged(uuid);
drop function public.get_google_calendar_connection(boolean);
drop function public.set_google_calendar_backoff(timestamp with time zone);
drop function public.finalize_patient_file(uuid);
drop function public.archive_patient_file(uuid,text);
drop function public.request_patient_file_deletion(uuid,text);
drop function public.claim_patient_file_deletion_jobs(integer);
drop function public.complete_patient_file_deletion(uuid,uuid,boolean);
drop function public.fail_patient_file_deletion_job(uuid,uuid,text);
drop function public.list_expired_patient_file_reservations(integer,integer);
drop function public.claim_google_calendar_sync_jobs(integer);
drop function public.complete_google_calendar_sync_job(uuid,uuid,uuid,bigint,text,text,text,timestamp with time zone,text,bigint);
drop function public.reschedule_google_calendar_sync_job(uuid,uuid,timestamp with time zone,text,bigint);
drop function public.fail_google_calendar_sync_job(uuid,uuid,uuid,bigint,text,bigint);
drop function public.drop_stale_google_calendar_sync_job(uuid,uuid,bigint);
drop function internal.invoke_patient_file_reconciliation_worker();
drop function public.retry_patient_file_deletion(uuid,uuid);
drop function public.enqueue_orphaned_patient_file_deletion(uuid,uuid,text,uuid,text,integer);
drop function public.list_expired_patient_file_reservations_paginated(integer,integer,timestamp with time zone,uuid);
drop function public.get_patient_file_reconciliation_state(text);
drop function public.save_patient_file_reconciliation_state(text,timestamp with time zone,uuid,text,integer,boolean);
drop function internal.sanitize_telemetry_metrics(jsonb);
drop function internal.prune_worker_telemetry(integer,integer);
drop function public.record_worker_telemetry(text,text,text,text,text,integer,text,jsonb);
drop function internal.invoke_patient_file_cleanup_worker();

select cron.unschedule(jobid) from cron.job where jobname in (
 'dentallife-google-calendar-sync','dentallife-patient-file-cleanup',
 'dentallife-patient-file-reconciliation','dentallife-prune-worker-telemetry');

drop table internal.google_calendar_sync_jobs,internal.patient_file_deletions,
 internal.patient_file_reconciliation_state, internal.patient_save_operations,
 internal.staff_provisioning,internal.worker_telemetry;
alter table internal.google_calendar_connections drop column generation,drop column backoff_until,drop column last_synced_at;

alter table public.appointments
 add column invitation_status text not null default 'not_sent'
 check(invitation_status in ('not_sent','pending','sent','failed','cancelled')),
 add column invitation_sent_at timestamptz,
 add column invitation_error text,
 add column invitation_account text;
update public.appointments a set invitation_status=case when google_sync_status='synced' then 'sent' else 'failed' end,
 invitation_sent_at=google_synced_at,invitation_account=(select account_email from internal.google_calendar_connections where id=1)
 where google_event_id is not null;
alter table public.appointments drop column google_calendar_id,drop column google_sync_status,
 drop column google_synced_at,drop column google_sync_error,drop column google_sync_revision;

create function internal.invalidate_invitation() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='patients' then
  update public.appointments set invitation_status='failed',invitation_error='Email changed. Update invitation.'
  where patient_id=new.id and status='scheduled' and google_event_id is not null;
 elsif new.google_event_id is not null and new.status in ('scheduled','cancelled') then
  new.invitation_status:='failed';
  new.invitation_error:='Appointment changed. Retry the invitation request.';
 end if;
 return new;
end $$;
create trigger patient_email_changed after update of email on public.patients for each row when (new.email is distinct from old.email)
 execute function internal.invalidate_invitation();
create trigger appointment_changed before update of patient_id,start_at,end_at,status on public.appointments
 for each row execute function internal.invalidate_invitation();

alter table public.patient_files rename column storage_path to object_key;
update public.patient_files set upload_status='reserved' where upload_status='staged';
alter table public.patient_files drop column staged_at,drop column reserved_at,drop column finalized_at,
 drop constraint patient_files_upload_status_check,
 add constraint file_lifecycle check(upload_status in ('reserved','finalized','archived','deletion_pending'));
alter table public.patients add column last_save_id uuid,add column last_save_hash text;

insert into internal.audit_logs(actor_id,action,entity_type,entity_id,occurred_at,metadata)
 select amended_by,'clinical_revision','visits',visit_id::text,amended_at,to_jsonb(r) from public.visit_revisions r;
drop table public.visit_revisions;
create index clinical_history on internal.audit_logs(entity_id,occurred_at) where action='clinical_revision';
create function public.visit_history(p_visit_id uuid) returns setof jsonb language sql stable security definer set search_path='' as $$
 select metadata from internal.audit_logs where action='clinical_revision' and entity_id=p_visit_id::text
 and internal.staff_role() is not null order by occurred_at
$$;

revoke all on all tables in schema public from anon,authenticated,public;
grant select on all tables in schema public to authenticated;
grant select,update on public.staff to service_role;
grant select,insert,update,delete on public.patient_files to service_role;
grant select,update on public.appointments to service_role;
grant select on public.patients,public.access_requests to service_role;
grant update(full_name,phone,designation,avatar_url) on public.staff to authenticated;
alter table public.staff add constraint staff_name check(length(btrim(full_name)) between 2 and 120);
create policy profile_read on public.staff for select to authenticated using
 ((select internal.staff_role()) in ('admin','super_admin') or (id=(select auth.uid()) and (select internal.staff_role()) is not null));
create policy profile_edit on public.staff for update to authenticated using
 (id=(select auth.uid()) and (select internal.staff_role()) is not null);
create policy request_read on public.access_requests for select to authenticated using ((select internal.staff_role()) in ('admin','super_admin'));

grant insert(patient_id,start_at,end_at,reason,notes,status),update(patient_id,start_at,end_at,reason,notes,status)
 on public.appointments to authenticated;
grant insert(patient_id,visit_id,treatment_type,description,status,treatment_date,tooth_numbers,notes,estimated_date),update(status)
 on public.treatments to authenticated;
alter table public.treatment_sessions alter column created_by set default auth.uid();
grant insert(treatment_id,visit_id,patient_id,session_notes,performed_at) on public.treatment_sessions to authenticated;
create or replace function public.current_staff_access()
returns table (
  role text,
  member_status text,
  full_name text,
  email text,
  phone text,
  designation text,
  avatar_url text,
  access_request_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_req_status text;
begin
  if v_uid is null then
    return;
  end if;

  select lower(au.email) into v_email
  from auth.users au
  where au.id = v_uid;

  if exists (select 1 from public.staff s where s.id = v_uid) then
    return query
    select
      s.role,
      case when internal.staff_role() is null then 'deactivated' else s.status end as member_status,
      s.full_name,
      coalesce(s.email, v_email) as email,
      s.phone,
      s.designation,
      s.avatar_url,
      'approved'::text as access_request_status
    from public.staff s
    where s.id = v_uid
    limit 1;
    return;
  end if;

  select ar.status into v_req_status
  from public.access_requests ar
  where lower(ar.email) = v_email
  order by ar.requested_at desc
  limit 1;

  return query select
    null::text,
    null::text,
    null::text,
    v_email,
    null::text,
    null::text,
    null::text,
    coalesce(v_req_status, 'none');
end;
$$;

create policy staff_read on public.patients for select to authenticated using ((select internal.staff_role()) is not null);
create policy staff_read on public.visits for select to authenticated using ((select internal.staff_role()) is not null);
create policy staff_read on public.appointments for select to authenticated using ((select internal.staff_role()) is not null);
create policy staff_add on public.appointments for insert to authenticated with check ((select internal.staff_role()) is not null);
create policy staff_edit on public.appointments for update to authenticated using ((select internal.staff_role()) is not null);
create policy staff_read on public.treatments for select to authenticated using ((select internal.staff_role()) is not null);
create policy staff_add on public.treatments for insert to authenticated with check ((select internal.staff_role()) is not null);
create policy staff_edit on public.treatments for update to authenticated using ((select internal.staff_role()) is not null);
create policy staff_read on public.treatment_sessions for select to authenticated using ((select internal.staff_role()) is not null);
create policy staff_add on public.treatment_sessions for insert to authenticated with check ((select internal.staff_role()) is not null);
create policy staff_read on public.patient_files for select to authenticated using ((select internal.staff_role()) is not null);
create extension if not exists pg_trgm with schema extensions;

-- PostgreSQL can bitmap-OR the four active-directory ILIKE predicates using
-- the same index. The existing filters and sort retain their exact semantics.
create index patients_active_substring_idx on public.patients using gin (
  full_name extensions.gin_trgm_ops,
  op_number extensions.gin_trgm_ops,
  phone extensions.gin_trgm_ops,
  phone_secondary extensions.gin_trgm_ops
) where archived_at is null;
-- A short, common search can stop after finding enough recent matches.
-- This also serves the unfiltered patient directory under its existing RLS.
create index patients_active_recent_idx on public.patients (updated_at desc)
where archived_at is null;

CREATE OR REPLACE FUNCTION public.amend_visit(p_visit_id uuid, p_chief_complaint text DEFAULT NULL::text, p_clinical_findings text DEFAULT NULL::text, p_diagnosis text DEFAULT NULL::text, p_clinical_notes text DEFAULT NULL::text, p_procedures_performed text DEFAULT NULL::text, p_consent_details text DEFAULT NULL::text, p_reason text DEFAULT NULL::text)
 RETURNS visits
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_visit public.visits%rowtype;
  v_next_rev integer;
  v_updated public.visits%rowtype;
begin
  if internal.staff_role() is null then
    raise insufficient_privilege using message = 'Active staff access required';
  end if;

  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'An amendment reason (at least 3 characters) is required';
  end if;

  select * into v_visit
  from public.visits
  where id = p_visit_id
  for update;

  if not found then
    raise exception 'Visit not found';
  end if;

  select count(*)+1 into v_next_rev from internal.audit_logs where action='clinical_revision' and entity_id=p_visit_id::text;
  perform set_config('dentallife.allow_visit_amendment', 'on', true);

  update public.visits
  set chief_complaint = coalesce(p_chief_complaint, chief_complaint),
      clinical_findings = coalesce(p_clinical_findings, clinical_findings),
      diagnosis = coalesce(p_diagnosis, diagnosis),
      clinical_notes = coalesce(p_clinical_notes, clinical_notes),
      procedures_performed = coalesce(p_procedures_performed, procedures_performed),
      consent_details = coalesce(p_consent_details, consent_details),
      finalized_at = coalesce(finalized_at, now()),
      amended_at = now(),
      amended_by = v_uid,
      amendment_reason = btrim(p_reason)
  where id = p_visit_id
  returning * into v_updated;

  perform internal.log_audit_event(
    v_uid,
    case when (internal.staff_role()='super_admin') then 'super_admin' when (internal.staff_role() in ('admin','super_admin')) then 'admin' else 'staff' end,
    'clinical_revision',
    'visits',
    p_visit_id::text,
    jsonb_build_object('id',gen_random_uuid(),'visit_id',p_visit_id,'patient_id',v_visit.patient_id,
      'amended_by',v_uid,'amended_at',now(),'amendment_reason',btrim(p_reason),
      'previous_data',to_jsonb(v_visit),'revision_number',v_next_rev)
  );

  return v_updated;
end;
$function$;

CREATE OR REPLACE FUNCTION public.complete_appointment_with_visit(p_appointment_id uuid, p_visited_at timestamp with time zone DEFAULT now(), p_chief_complaint text DEFAULT NULL::text, p_clinical_findings text DEFAULT NULL::text, p_diagnosis text DEFAULT NULL::text, p_clinical_notes text DEFAULT NULL::text, p_procedures_performed text DEFAULT NULL::text, p_consent_details text DEFAULT NULL::text, p_finalize boolean DEFAULT true)
 RETURNS visits
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_appt public.appointments%rowtype;
  v_visit public.visits%rowtype;
begin
  if internal.staff_role() is null then
    raise insufficient_privilege using message = 'Active staff access required';
  end if;

  select * into v_appt
  from public.appointments
  where id = p_appointment_id
  for update;

  if not found then
    raise exception 'Appointment not found';
  end if;
  if v_appt.status <> 'scheduled' then
    raise exception 'Only scheduled appointments can be completed with a visit';
  end if;

  update public.appointments
  set status = 'completed'
  where id = p_appointment_id;

  insert into public.visits (
    patient_id,
    appointment_id,
    visited_at,
    chief_complaint,
    clinical_findings,
    diagnosis,
    clinical_notes,
    procedures_performed,
    consent_details,
    created_by,
    finalized_at
  )
  values (
    v_appt.patient_id,
    v_appt.id,
    coalesce(p_visited_at, now()),
    p_chief_complaint,
    p_clinical_findings,
    p_diagnosis,
    p_clinical_notes,
    p_procedures_performed,
    p_consent_details,
    v_uid,
    case when p_finalize then now() else null end
  )
  returning * into v_visit;

  return v_visit;
end;
$function$;

CREATE OR REPLACE FUNCTION public.disconnect_google_calendar(p_actor_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM internal.assert_service_role();



  -- Delete the connection row
  DELETE FROM internal.google_calendar_connections WHERE id = 1;

  -- Log audit event
  PERFORM internal.log_audit_event(
    p_actor_id,
    'admin',
    'google_calendar_disconnected',
    'google_calendar_connections',
    '1',
    '{}'::jsonb
  );
END;
$function$;

CREATE OR REPLACE FUNCTION internal.enforce_treatment_invariants()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.patients p where p.id = new.patient_id and p.archived_at is not null) then
      raise exception 'Cannot record treatments for an archived patient';
    end if;
  else
    new.created_at := old.created_at;
    if new.patient_id is distinct from old.patient_id then
      raise exception 'Treatment patient_id is immutable';
    end if;
    if old.status = 'completed' and new.status in ('planned', 'in_progress') then
      raise exception 'Completed treatments cannot revert to %', new.status;
    end if;
  end if;

  if new.status = 'completed' then
    new.completed_at := coalesce(new.completed_at, now());
  else
    new.completed_at := null;
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    perform internal.log_audit_event(
      v_uid,
      case when (internal.staff_role()='super_admin') then 'super_admin' when (internal.staff_role() in ('admin','super_admin')) then 'admin' else 'staff' end,
      'treatment_status_changed',
      'treatments',
      new.id::text,
      jsonb_build_object('from', old.status, 'to', new.status)
    );
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_dashboard_snapshot(p_today_start timestamp with time zone, p_tomorrow_start timestamp with time zone, p_week_end timestamp with time zone, p_registered_since timestamp with time zone, p_include_access_requests boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with appointments as (
    select a.id, a.patient_id, a.start_at, a.end_at, a.status, a.reason
    from public.appointments a
    where a.start_at >= p_today_start and a.start_at < p_week_end
      and (a.start_at < p_tomorrow_start or a.status = 'scheduled')
  ), visible_appointments as (
    select * from appointments where start_at < p_tomorrow_start
    union all
    (select * from appointments where start_at >= p_tomorrow_start order by start_at, id limit 5)
  ), appointment_summary as (
    select jsonb_agg(to_jsonb(a) || jsonb_build_object('patients',
             jsonb_build_object('full_name', p.full_name, 'op_number', p.op_number))
           order by a.start_at, a.id) filter (where a.start_at < p_tomorrow_start) as today,
           jsonb_agg(to_jsonb(a) || jsonb_build_object('patients',
             jsonb_build_object('full_name', p.full_name, 'op_number', p.op_number))
           order by a.start_at, a.id) filter (where a.start_at >= p_tomorrow_start) as upcoming
    from visible_appointments a
    left join public.patients p on p.id = a.patient_id
  ), patient_counts as (
    select count(*) as active,
           count(*) filter (where p.created_at >= p_registered_since) as registered
    from public.patients p where p.archived_at is null
  ), pending_requests as (
    select r.id, r.full_name, r.designation, r.requested_at
    from public.access_requests r
    where p_include_access_requests and (select (internal.staff_role() in ('admin','super_admin')))
      and r.status = 'pending'
  )
  select jsonb_build_object(
    'todayRows', coalesce(a.today, '[]'::jsonb),
    'upcomingRows', coalesce(a.upcoming, '[]'::jsonb),
    'upcomingCount', (select count(*) from appointments where start_at >= p_tomorrow_start),
    'activePatients', p.active,
    'registeredThisWeek', p.registered,
    'recentRegistrations', coalesce((
      select jsonb_agg(r order by r.created_at desc, r.id)
      from (select id, full_name, op_number, created_at from public.patients
        where archived_at is null order by created_at desc, id limit 5) r
    ), '[]'::jsonb),
    'pendingAccess', case when p_include_access_requests and (select (internal.staff_role() in ('admin','super_admin'))) then coalesce((
      select jsonb_agg(r order by r.requested_at desc, r.id)
      from (select * from pending_requests order by requested_at desc, id limit 3) r
    ), '[]'::jsonb) end,
    'pendingAccessCount', (select count(*) from pending_requests)
  )
  from appointment_summary a cross join patient_counts p;
$function$;

CREATE OR REPLACE FUNCTION public.get_google_calendar_connection(p_include_secret boolean DEFAULT false)
 RETURNS TABLE(account_email text, status text, last_error text, encrypted_refresh_token text, token_iv text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM internal.assert_service_role();

  RETURN QUERY
  SELECT
    c.account_email,
    c.status,
    c.last_error,
    CASE WHEN p_include_secret THEN c.encrypted_refresh_token ELSE NULL END,
    CASE WHEN p_include_secret THEN c.token_iv ELSE NULL END
  FROM internal.google_calendar_connections c
  WHERE c.id = 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_google_calendar_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if coalesce(internal.staff_role(),'') not in ('admin','super_admin') then
    raise sqlstate 'PT403' using message = 'Administrator access required';
  end if;

  return (
    select jsonb_build_object(
      'connected', coalesce(c.status = 'connected', false),
      'status', coalesce(c.status, 'not_connected'),
      'account_email', c.account_email,
      'error', c.last_error
    )
    from (values (1)) connection(id)
    left join internal.google_calendar_connections c on c.id = connection.id
  );
end;
$function$;

CREATE OR REPLACE FUNCTION internal.normalize_and_audit_patient()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
begin
  new.op_number := btrim(new.op_number);
  new.full_name := btrim(new.full_name);
  new.email := lower(nullif(btrim(new.email), ''));
  new.phone := nullif(btrim(new.phone), '');
  new.phone_secondary := nullif(btrim(new.phone_secondary), '');
  new.address := nullif(btrim(new.address), '');
  new.medical_alerts := nullif(btrim(new.medical_alerts), '');
  new.general_notes := nullif(btrim(new.general_notes), '');

  if new.date_of_birth is not null then
    new.age_years := null;
    new.age_recorded_at := null;
  elsif new.age_years is not null and new.age_recorded_at is null then
    new.age_recorded_at := current_date;
  elsif new.age_years is null then
    new.age_recorded_at := null;
  end if;

  if tg_op = 'INSERT' then
    if new.archived_at is not null then
      new.archived_by := v_uid;
    else
      new.archived_by := null;
    end if;
    return new;
  end if;

  new.created_at := old.created_at;

  if new.op_number is distinct from old.op_number and not (internal.staff_role() in ('admin','super_admin')) then
    raise insufficient_privilege using message = 'Only administrators can change a patient OP number';
  end if;

  if new.archived_at is not null and old.archived_at is null then
    new.archived_by := v_uid;
    perform internal.log_audit_event(
      v_uid,
      case when (internal.staff_role()='super_admin') then 'super_admin' when (internal.staff_role() in ('admin','super_admin')) then 'admin' else 'staff' end,
      'patient_archived',
      'patients',
      new.id::text,
      jsonb_build_object('op_number', new.op_number)
    );
  elsif new.archived_at is null and old.archived_at is not null then
    new.archived_by := null;
    perform internal.log_audit_event(
      v_uid,
      case when (internal.staff_role()='super_admin') then 'super_admin' when (internal.staff_role() in ('admin','super_admin')) then 'admin' else 'staff' end,
      'patient_restored',
      'patients',
      new.id::text,
      jsonb_build_object('op_number', new.op_number)
    );
  else
    new.archived_by := old.archived_by;
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_patient_tx(p_operation_id uuid, p_input jsonb, p_patient_id uuid DEFAULT NULL::uuid, p_expected_revision bigint DEFAULT NULL::bigint, p_treatments jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_role text := case
    when (internal.staff_role()='super_admin') then 'super_admin'
    when (internal.staff_role() in ('admin','super_admin')) then 'admin'
    else 'staff'
  end;
  v_payload jsonb;
  v_hash text;
  v_patient public.patients%rowtype;
  v_op_owner public.patients%rowtype;
  v_patient_id uuid;
  v_revision bigint;
  v_op text := btrim(coalesce(p_input->>'op_number', ''));
  v_name text := btrim(coalesce(p_input->>'full_name', ''));
  v_phone text := btrim(coalesce(p_input->>'phone', ''));
  v_age_text text := btrim(coalesce(p_input->>'age_years', ''));
  v_age smallint;
  v_sex text := nullif(btrim(coalesce(p_input->>'sex', '')), '');
  v_blood text := nullif(btrim(coalesce(p_input->>'blood_group', '')), '');
  v_email text := lower(nullif(btrim(coalesce(p_input->>'email', '')), ''));
  v_treatments jsonb := coalesce(p_treatments, '[]'::jsonb);
  v_treatment jsonb;
  v_treatments_count integer := 0;
  v_response jsonb;
  v_op_owner_json jsonb;
begin
  if internal.staff_role() is null then
    raise insufficient_privilege using message = 'Active staff access required';
  end if;
  if p_operation_id is null then
    raise exception 'Operation identifier is required' using errcode = '22023';
  end if;
  if p_input is null or jsonb_typeof(p_input) <> 'object' then
    raise exception 'Patient payload must be an object' using errcode = '22023';
  end if;
  if jsonb_typeof(v_treatments) <> 'array' then
    raise exception 'Treatments payload must be an array' using errcode = '22023';
  end if;

  v_payload := jsonb_build_object(
    'patient_id', p_patient_id,
    'expected_revision', p_expected_revision,
    'input', p_input,
    'treatments', v_treatments
  );
  v_hash := md5(v_payload::text);

  -- Lock the existing patient on edits. On creation the operation UUID is the patient key.
  select * into v_patient from public.patients where id=coalesce(p_patient_id,p_operation_id) for update;
  if found and v_patient.last_save_id=p_operation_id then
    if v_patient.last_save_hash<>v_hash then
      return jsonb_build_object('outcome','operation_conflict','message','Review the latest patient before saving again.');
    end if;
    return jsonb_build_object('outcome','ok','patient_id',v_patient.id,'revision',v_patient.revision,'treatments',jsonb_array_length(v_treatments));
  end if;
  -- Typed validation (constraints and triggers remain the backstop).
  if v_op = '' then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'op_number', 'message', 'Enter OP number, e.g. 2026-0418.');
  elsif v_name = '' then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'full_name', 'message', 'Enter patient name.');
  elsif v_phone = '' then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'phone', 'message', 'Enter a phone number.');
  elsif v_age_text <> '' and v_age_text !~ '^[0-9]{1,3}$' then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'age_years', 'message', 'Enter age between 0 and 125.');
  elsif v_age_text ~ '^[0-9]{1,3}$' and v_age_text::integer > 125 then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'age_years', 'message', 'Enter age between 0 and 125.');
  elsif v_sex is not null and v_sex not in ('Male', 'Female', 'Other') then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'sex', 'message', 'Choose a valid sex.');
  elsif v_blood is not null and v_blood not in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown') then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'blood_group', 'message', 'Choose a valid blood group.');
  elsif v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    v_response := jsonb_build_object('outcome', 'validation', 'field', 'email', 'message', 'Enter a valid email address.');
  end if;

  if v_response is null then
    for v_treatment in select value from jsonb_array_elements(v_treatments) loop
      if jsonb_typeof(v_treatment) <> 'object'
        or btrim(coalesce(v_treatment->>'treatment_type', '')) = '' then
        v_response := jsonb_build_object('outcome', 'validation', 'field', 'treatments', 'message', 'Each treatment needs a type.');
        exit;
      end if;
      if coalesce(v_treatment->>'status', 'completed') not in ('planned', 'in_progress', 'completed') then
        v_response := jsonb_build_object('outcome', 'validation', 'field', 'treatments', 'message', 'Unsupported treatment status.');
        exit;
      end if;
      if nullif(v_treatment->>'visit_id', '') is not null
        and (v_treatment->>'visit_id') !~ '^[0-9a-fA-F-]{36}$' then
        v_response := jsonb_build_object('outcome', 'validation', 'field', 'treatments', 'message', 'Invalid treatment visit.');
        exit;
      end if;
      if nullif(v_treatment->>'visit_id', '') is not null and not exists (
        select 1 from public.visits v
        where v.id = (v_treatment->>'visit_id')::uuid
          and v.patient_id = p_patient_id
      ) then
        v_response := jsonb_build_object('outcome', 'validation', 'field', 'treatments', 'message', 'Treatment visit does not belong to this patient.');
        exit;
      end if;
    end loop;
  end if;

  if v_response is null and p_patient_id is null then
    select * into v_op_owner
    from public.patients p
    where lower(btrim(p.op_number)) = lower(v_op)
    limit 1;
    if found then
      v_response := jsonb_build_object(
        'outcome', 'op_conflict',
        'op_owner', jsonb_build_object(
          'id', v_op_owner.id,
          'full_name', v_op_owner.full_name,
          'archived', v_op_owner.archived_at is not null
        )
      );
    end if;
  end if;

  if v_response is null and p_patient_id is not null then
    select * into v_patient
    from public.patients p
    where p.id = p_patient_id
    for update;

    if not found then
      v_response := jsonb_build_object('outcome', 'not_found', 'message', 'Patient not found.');
    elsif p_expected_revision is null then
      v_response := jsonb_build_object('outcome', 'validation', 'field', 'revision', 'message', 'Expected revision is required for updates.');
    elsif v_patient.revision <> p_expected_revision then
      v_response := jsonb_build_object(
        'outcome', 'conflict',
        'current_revision', v_patient.revision,
        'current', jsonb_build_object(
          'op_number', v_patient.op_number,
          'full_name', v_patient.full_name,
          'age_years', v_patient.age_years,
          'sex', v_patient.sex,
          'phone', v_patient.phone,
          'phone_secondary', v_patient.phone_secondary,
          'email', v_patient.email,
          'address', v_patient.address,
          'blood_group', v_patient.blood_group,
          'medical_alerts', v_patient.medical_alerts,
          'general_notes', v_patient.general_notes,
          'archived_at', v_patient.archived_at,
          'created_at', v_patient.created_at
        )
      );
    elsif v_patient.archived_at is not null then
      v_response := jsonb_build_object('outcome', 'validation', 'field', 'archive', 'message', 'Archived patients cannot be edited. Restore the patient first.');
    elsif v_op <> btrim(v_patient.op_number) and not (internal.staff_role() in ('admin','super_admin')) then
      v_response := jsonb_build_object('outcome', 'forbidden', 'message', 'Only administrators can change a patient OP number.');
    else
      select * into v_op_owner
      from public.patients p
      where lower(btrim(p.op_number)) = lower(v_op)
        and p.id <> p_patient_id
      limit 1;
      if found then
        v_response := jsonb_build_object(
          'outcome', 'op_conflict',
          'op_owner', jsonb_build_object(
            'id', v_op_owner.id,
            'full_name', v_op_owner.full_name,
            'archived', v_op_owner.archived_at is not null
          )
        );
      end if;
    end if;
  end if;

  if v_response is not null then

    return v_response;
  end if;

  if v_age_text <> '' then
    v_age := v_age_text::smallint;
  else
    v_age := null;
  end if;

  begin
    if p_patient_id is null then
      insert into public.patients (
        id,last_save_id,last_save_hash,created_at, op_number, full_name, age_years, sex, phone, phone_secondary,
        email, address, blood_group, medical_alerts, general_notes
      ) values (
        p_operation_id,p_operation_id,v_hash,coalesce((p_input->>'created_at')::timestamptz, now()),
        v_op, v_name, v_age, v_sex, v_phone,
        nullif(btrim(coalesce(p_input->>'phone_secondary', '')), ''),
        v_email,
        nullif(btrim(coalesce(p_input->>'address', '')), ''),
        v_blood,
        nullif(btrim(coalesce(p_input->>'medical_alerts', '')), ''),
        nullif(btrim(coalesce(p_input->>'general_notes', '')), '')
      )
      returning id, revision into v_patient_id, v_revision;
    else
      update public.patients p
      set last_save_id=p_operation_id,last_save_hash=v_hash,op_number = v_op,
          full_name = v_name,
          age_years = v_age, age_recorded_at=case when p.age_years is distinct from v_age then current_date else p.age_recorded_at end,
          sex = v_sex,
          phone = v_phone,
          phone_secondary = nullif(btrim(coalesce(p_input->>'phone_secondary', '')), ''),
          email = v_email,
          address = nullif(btrim(coalesce(p_input->>'address', '')), ''),
          blood_group = v_blood,
          medical_alerts = nullif(btrim(coalesce(p_input->>'medical_alerts', '')), ''),
          general_notes = nullif(btrim(coalesce(p_input->>'general_notes', '')), '')
      where p.id = p_patient_id
      returning p.id, p.revision into v_patient_id, v_revision;
    end if;
  exception when unique_violation then
    select * into v_op_owner
    from public.patients p
    where lower(btrim(p.op_number)) = lower(v_op)
    limit 1;
    v_response := jsonb_build_object(
      'outcome', 'op_conflict',
      'op_owner', jsonb_build_object(
        'id', v_op_owner.id,
        'full_name', v_op_owner.full_name,
        'archived', v_op_owner.archived_at is not null
      )
    );

    return v_response;
  end;

  for v_treatment in select value from jsonb_array_elements(v_treatments) loop
    insert into public.treatments (
      patient_id, visit_id, treatment_type, description, status,
      treatment_date, tooth_numbers
    ) values (
      v_patient_id,
      nullif(v_treatment->>'visit_id', '')::uuid,
      btrim(v_treatment->>'treatment_type'),
      nullif(btrim(coalesce(v_treatment->>'description', '')), ''),
      coalesce(v_treatment->>'status', 'completed'),
      nullif(v_treatment->>'treatment_date', '')::date,
      case
        when jsonb_typeof(v_treatment->'tooth_numbers') = 'array'
          then array(select jsonb_array_elements_text(v_treatment->'tooth_numbers'))
        else null
      end
    );
    v_treatments_count := v_treatments_count + 1;
  end loop;

  perform internal.log_audit_event(
    v_uid,
    v_role,
    case when p_patient_id is null then 'patient_created' else 'patient_updated' end,
    'patients',
    v_patient_id::text,
    jsonb_build_object(
      'revision', v_revision,
      'treatments', v_treatments_count,
      'operation_id', p_operation_id
    )
  );

  v_response := jsonb_build_object(
    'outcome', 'ok',
    'patient_id', v_patient_id,
    'revision', v_revision,
    'treatments', v_treatments_count
  );



  return v_response;
end;
$function$;

CREATE OR REPLACE FUNCTION public.search_active_patients(p_name_pattern text, p_code_pattern text, p_limit integer)
 RETURNS TABLE(id uuid, op_number text, full_name text, age_years smallint, sex text, phone text, phone_secondary text, email text, created_at timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET plan_cache_mode TO 'force_custom_plan'
AS $function$
begin
  if internal.staff_role() is null then
    raise sqlstate 'PT403' using message = 'Active clinic authorization required.';
  end if;

  return query
  select p.id, p.op_number, p.full_name, internal.effective_patient_age(p.date_of_birth,p.age_years), p.sex, p.phone, p.phone_secondary,
         p.email, p.created_at, p.updated_at
  from public.patients p
  where p.archived_at is null
    and (p.full_name ilike p_name_pattern or p.op_number ilike p_code_pattern
      or p.phone ilike p_code_pattern or p.phone_secondary ilike p_code_pattern)
  order by p.updated_at desc
  limit greatest(1, least(coalesce(p_limit, 20), 100));
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_patient_archived_tx(p_patient_id uuid, p_expected_revision bigint, p_archived boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_role text := case
    when (internal.staff_role()='super_admin') then 'super_admin'
    when (internal.staff_role() in ('admin','super_admin')) then 'admin'
    else 'staff'
  end;
  v_patient public.patients%rowtype;
  v_revision bigint;
begin
  if internal.staff_role() is null then
    raise insufficient_privilege using message = 'Active staff access required';
  end if;
  if p_patient_id is null or p_archived is null then
    raise exception 'Patient and archive target are required' using errcode = '22023';
  end if;

  select * into v_patient
  from public.patients p
  where p.id = p_patient_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found', 'message', 'Patient not found.');
  end if;
  if p_expected_revision is null then
    return jsonb_build_object('outcome', 'validation', 'field', 'revision', 'message', 'Expected revision is required.');
  end if;

  if (v_patient.archived_at is not null) = p_archived then
    -- Idempotent no-op; still reports the current revision so a stale caller
    -- can refetch.
    return jsonb_build_object(
      'outcome', 'ok',
      'patient_id', v_patient.id,
      'revision', v_patient.revision,
      'archived', p_archived,
      'unchanged', true
    );
  end if;
  if v_patient.revision <> p_expected_revision then
    return jsonb_build_object(
      'outcome', 'conflict',
      'current_revision', v_patient.revision,
      'current', jsonb_build_object(
        'op_number', v_patient.op_number,
        'full_name', v_patient.full_name,
        'medical_alerts', v_patient.medical_alerts,
        'general_notes', v_patient.general_notes,
        'archived_at', v_patient.archived_at,
        'created_at', v_patient.created_at
      )
    );
  end if;

  update public.patients
  set archived_at = case when p_archived then now() else null end
  where id = p_patient_id
  returning revision into v_revision;

  return jsonb_build_object(
    'outcome', 'ok',
    'patient_id', p_patient_id,
    'revision', v_revision,
    'archived', p_archived
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.submit_access_request(p_full_name text, p_email text, p_designation text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_name text;
  v_email text;
  v_designation text;
  v_recent_count integer;
  v_confirmation constant text :=
    'Your access request has been submitted. The clinic administrator will review your request.';
begin
  -- Raw-size guards first: never run trim/regex over unbounded input.
  if char_length(coalesce(p_full_name, '')) > 1000 then
    return jsonb_build_object(
      'outcome', 'validation',
      'message', 'Enter your full name (2 to 120 characters).'
    );
  end if;

  if char_length(coalesce(p_email, '')) > 254 then
    return jsonb_build_object(
      'outcome', 'validation',
      'message', 'Enter a valid email address.'
    );
  end if;

  if char_length(coalesce(p_designation, '')) > 1000 then
    return jsonb_build_object(
      'outcome', 'validation',
      'message', 'Enter a short designation.'
    );
  end if;

  v_name := btrim(coalesce(p_full_name, ''));
  v_email := lower(btrim(coalesce(p_email, '')));
  v_designation := nullif(left(btrim(coalesce(p_designation, '')), 100), '');

  if char_length(v_name) < 2 or char_length(v_name) > 120
     or v_name ~ '[[:cntrl:]]' then
    return jsonb_build_object(
      'outcome', 'validation',
      'message', 'Enter your full name (2 to 120 characters).'
    );
  end if;

  if char_length(v_email) < 3 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return jsonb_build_object(
      'outcome', 'validation',
      'message', 'Enter a valid email address.'
    );
  end if;

  -- Serialize the count-then-insert sequence across concurrent anonymous
  -- submissions so the global cap holds atomically. The lock is released at
  -- transaction end; through PostgREST each submission is one transaction.
  perform pg_advisory_xact_lock(hashtext('dentallife:submit_access_request'));

  select count(*)::int into v_recent_count
  from public.access_requests ar
  where ar.requested_at >= now() - interval '5 minutes';

  if v_recent_count >= 20 then
    return jsonb_build_object(
      'outcome', 'rate_limited',
      'message', 'Too many access requests right now. Please try again later.'
    );
  end if;

  -- Privacy-preserving short-circuit: never reveal existing members or pending requests
  if exists (
    select 1
    from public.staff cm
    join auth.users u on u.id = cm.id
    where lower(u.email) = v_email
      and u.deleted_at is null
  ) then
    return jsonb_build_object('outcome', 'ok', 'submitted', true, 'message', v_confirmation);
  end if;

  if exists (
    select 1 from public.access_requests ar
    where lower(ar.email) = v_email
      and (ar.status = 'pending' or ar.requested_at >= now() - interval '15 minutes')
  ) then
    return jsonb_build_object('outcome', 'ok', 'submitted', true, 'message', v_confirmation);
  end if;

  begin
    insert into public.access_requests (full_name, email, designation, status)
    values (v_name, v_email, v_designation, 'pending');
  exception when unique_violation then
    null;
  end;

  return jsonb_build_object('outcome', 'ok', 'submitted', true, 'message', v_confirmation);
end;
$function$;

CREATE OR REPLACE FUNCTION public.upsert_google_calendar_connection(p_account_email text, p_encrypted_refresh_token text, p_token_iv text, p_actor_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM internal.assert_service_role();

  INSERT INTO internal.google_calendar_connections (
    id, account_email, encrypted_refresh_token, token_iv, status, last_error
  )
  VALUES (
    1, lower(btrim(p_account_email)), p_encrypted_refresh_token, p_token_iv, 'connected', NULL
  )
  ON CONFLICT (id) DO UPDATE
  SET account_email = excluded.account_email,
      encrypted_refresh_token = excluded.encrypted_refresh_token,
      token_iv = excluded.token_iv,
      status = 'connected',
      last_error = NULL;

  PERFORM internal.log_audit_event(
    p_actor_id,
    'admin',
    'google_calendar_connected',
    'google_calendar_connections',
    '1',
    jsonb_build_object('account_email', lower(btrim(p_account_email)))
  );
END;
$function$;

revoke execute on all functions in schema public from public,anon,authenticated,service_role;
revoke execute on all functions in schema internal from public,anon,authenticated;
grant execute on function internal.staff_role() to authenticated;
grant execute on function public.submit_access_request to anon, authenticated;
grant execute on function public.get_team_directory, public.current_staff_access, public.change_staff,
 public.reject_access_request, public.record_login_activity, public.complete_my_account_setup,
 public.save_patient_tx, public.set_patient_archived_tx, public.search_active_patients,
 public.get_dashboard_snapshot, public.complete_appointment_with_visit, public.amend_visit,
 public.visit_history, public.get_google_calendar_status to authenticated;
grant execute on function public.authorize_staff, public.get_google_calendar_connection,
 public.create_google_calendar_oauth_state, public.consume_google_calendar_oauth_state,
 public.mark_google_calendar_connection_expired, public.disconnect_google_calendar,
 public.upsert_google_calendar_connection to service_role;
notify pgrst,'reload schema';
