create function internal.lock_administrative_clinic_row()
returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.clinics where id = '00000000-0000-0000-0000-000000000001' for update;
  if not found then raise exception 'Clinic configuration missing'; end if;
end;
$$;

create or replace function internal.lock_administrative_clinic()
returns void language plpgsql set search_path = '' as $$
begin
  perform internal.assert_service_role();
  perform internal.lock_administrative_clinic_row();
end;
$$;

create function internal.reject_clinic_access_request(p_actor_id uuid, p_request_id uuid, p_reason text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_actor text;
  v_row public.access_requests%rowtype;
  v_claim_id uuid;
begin
  perform internal.lock_administrative_clinic_row();
  v_actor := internal.lock_clinic_actor(p_actor_id, null, true);
  select * into v_row from public.access_requests
  where id = p_request_id and clinic_id = '00000000-0000-0000-0000-000000000001' for update;
  if not found then raise sqlstate 'PT404' using message = 'Access request not found.'; end if;
  if v_row.status = 'approved' then
    raise sqlstate 'PT409' using message = 'Request has already been approved.';
  end if;
  if v_row.status = 'rejected' then return jsonb_build_object('rejected', true); end if;

  delete from internal.staff_provisioning where email = lower(v_row.email)
    and (request_id = v_row.id or request_id is null) and completed_user_id is null
    returning id into v_claim_id;
  update public.access_requests set status = 'rejected', reviewed_at = clock_timestamp(),
    reviewed_by = p_actor_id, rejection_reason = nullif(left(btrim(p_reason), 300), '')
  where id = p_request_id;

  perform internal.log_audit_event(p_actor_id, v_actor, 'access_request_rejected',
    'access_requests', p_request_id::text, jsonb_build_object('cancelled_reservation', v_claim_id));
  return jsonb_build_object('rejected', true);
end;
$$;

create or replace function public.admin_reject_access_request(
  p_actor_id uuid, p_request_id uuid, p_reason text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform internal.assert_service_role();
  return internal.reject_clinic_access_request(p_actor_id, p_request_id, p_reason);
end;
$$;

create function public.reject_clinic_access_request(p_request_id uuid, p_reason text default null)
returns jsonb language sql security definer set search_path = '' as $$
  select internal.reject_clinic_access_request(auth.uid(), p_request_id, p_reason);
$$;

create function internal.retry_patient_file_deletion(p_job_id uuid, p_actor_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_job internal.patient_file_deletions%rowtype;
  v_role text;
begin
  perform internal.lock_administrative_clinic_row();
  v_role := internal.lock_clinic_actor(p_actor_id, null, true);

  update internal.patient_file_deletions
  set status = 'pending', attempts = 0, available_at = now(),
    locked_until = null, worker_token = null, last_error = null
  where id = p_job_id and status = 'failed'
  returning * into v_job;

  if not found then return false; end if;
  perform internal.log_audit_event(p_actor_id, v_role, 'patient_file_deletion_retried',
    'patient_files', v_job.file_id::text,
    jsonb_build_object('patient_id', v_job.patient_id, 'deletion_job_id', v_job.id, 'actor_id', p_actor_id));
  return true;
end;
$$;

create or replace function public.retry_patient_file_deletion(p_job_id uuid, p_actor_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform internal.assert_service_role();
  return internal.retry_patient_file_deletion(p_job_id, p_actor_id);
end;
$$;

create function public.retry_failed_patient_file_deletion(p_job_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not internal.retry_patient_file_deletion(p_job_id, auth.uid()) then
    raise sqlstate 'PT404' using message = 'Job not found or not in failed state.';
  end if;
  return true;
end;
$$;

revoke execute on function internal.lock_administrative_clinic_row(),
  internal.reject_clinic_access_request(uuid, uuid, text), internal.retry_patient_file_deletion(uuid, uuid)
from public, anon, authenticated, service_role;
revoke execute on function public.reject_clinic_access_request(uuid, text),
  public.retry_failed_patient_file_deletion(uuid) from public, anon, authenticated;
grant execute on function public.reject_clinic_access_request(uuid, text),
  public.retry_failed_patient_file_deletion(uuid) to authenticated;
