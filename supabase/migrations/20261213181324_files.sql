-- Each reservation owns one permanent key. Only the Edge Function can change
-- lifecycle state; the browser may write only the corresponding staging/ key.
alter table public.patient_files
  alter column upload_status set default 'reserved',
  alter column object_key set default ('files/' || gen_random_uuid()::text),
  add column updated_at timestamptz not null default now(),
  drop constraint file_lifecycle,
  add constraint file_lifecycle check (upload_status in
    ('reserved', 'finalized', 'archived', 'deletion_pending', 'deleted')),
  add constraint file_key check (object_key ~ '^files/[0-9a-f-]{36}$'),
  add constraint file_type check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  add constraint file_max_size check (file_size <= 15728640);
create trigger patient_files_updated before update on public.patient_files
  for each row execute function public.set_updated_at();

-- The composite visit/patient index already covers visit lookup and its FK.
drop index if exists public.patient_files_visit_idx;
revoke all on public.patient_files from authenticated, service_role;
grant select (id, patient_id, visit_id, category, original_file_name, mime_type,
  file_size, description, uploaded_by, upload_status, created_at, updated_at, archived_at)
  on public.patient_files to authenticated;
drop policy staff_read on public.patient_files;
create policy staff_read on public.patient_files for select to authenticated using (
  (upload_status = 'finalized' and (select internal.staff_role()) is not null)
  or (upload_status in ('archived', 'deletion_pending')
      and (select internal.staff_role()) in ('admin', 'super_admin'))
);

-- Recheck the verified Auth user at every transition, including after R2 I/O.
-- The row lock couples permission, lifecycle and audit without a separate queue.
create function public.patient_file_action(
  p_actor uuid, p_action text, p_reference uuid, p_upload jsonb default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor_role text;
  f public.patient_files;
  event_name text;
begin
  select s.role into actor_role from public.staff s join auth.users u on u.id = s.id
    where s.id = p_actor and s.status = 'active' and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now()) for share of s;
  if not found then raise insufficient_privilege; end if;

  if p_action = 'reserve' then
    -- The existing unique (uploaded_by, operation_id) index also serializes
    -- retries after an interrupted response. The composite FK checks the visit.
    insert into public.patient_files (uploaded_by, operation_id, patient_id, visit_id,
      category, original_file_name, mime_type, file_size, description)
    values (p_actor, p_reference, (p_upload->>'patientId')::uuid, (p_upload->>'visitId')::uuid,
      p_upload->>'category', p_upload->>'originalFileName', p_upload->>'mimeType',
      (p_upload->>'fileSize')::bigint, p_upload->>'description')
    on conflict (uploaded_by, operation_id) where operation_id is not null do nothing
    returning * into f;
    if found then
      event_name := 'patient_file_reserved';
    else
      select * into strict f from public.patient_files
        where uploaded_by = p_actor and operation_id = p_reference for update;
      if (f.patient_id, f.visit_id, f.category, f.original_file_name, f.mime_type, f.file_size, f.description)
        is distinct from ((p_upload->>'patientId')::uuid, (p_upload->>'visitId')::uuid,
          p_upload->>'category', p_upload->>'originalFileName', p_upload->>'mimeType',
          (p_upload->>'fileSize')::bigint, p_upload->>'description') then
        raise exception 'Upload metadata changed' using errcode = 'PT409';
      end if;
    end if;
  else
    select * into f from public.patient_files where id = p_reference for update;
    if not found then raise exception 'File unavailable' using errcode = 'PT404'; end if;
  end if;

  if p_action in ('reserve', 'confirm', 'finalize') then
    if f.uploaded_by is distinct from p_actor then raise insufficient_privilege; end if;
    if f.upload_status not in ('reserved', 'finalized') then
      raise exception 'Upload no longer available' using errcode = 'PT409';
    end if;
    if f.upload_status = 'reserved' then
      perform 1 from public.patients where id = f.patient_id and archived_at is null for share;
      if not found then raise exception 'Patient unavailable' using errcode = 'PT409'; end if;
      if p_action = 'finalize' then
        update public.patient_files set upload_status = 'finalized' where id = f.id returning * into f;
        event_name := 'patient_file_finalized';
      end if;
    end if;
  elsif p_action in ('preview', 'download') then
    if f.upload_status <> 'finalized' then
      raise exception 'File unavailable' using errcode = 'PT404';
    end if;
    event_name := 'patient_file_' || p_action || '_authorized';
  elsif actor_role not in ('admin', 'super_admin') then
    raise insufficient_privilege;
  elsif p_action = 'archive' and f.upload_status in ('finalized', 'archived') then
    if f.upload_status = 'finalized' then
      update public.patient_files set upload_status = 'archived', archived_at = now(), archived_by = p_actor
        where id = f.id returning * into f;
      event_name := 'patient_file_archived';
    end if;
  elsif p_action = 'delete' and f.upload_status in ('archived', 'deletion_pending', 'deleted') then
    if f.upload_status = 'archived' then
      update public.patient_files set upload_status = 'deletion_pending' where id = f.id returning * into f;
      event_name := 'patient_file_deletion_requested';
    elsif f.upload_status = 'deletion_pending' then
      event_name := 'patient_file_deletion_retried';
    end if;
  elsif p_action = 'complete_delete' and f.upload_status in ('deletion_pending', 'deleted') then
    if f.upload_status = 'deletion_pending' then
      update public.patient_files set upload_status = 'deleted' where id = f.id returning * into f;
      event_name := 'patient_file_deleted';
    end if;
  else
    raise exception 'Invalid file transition' using errcode = 'PT409';
  end if;

  if event_name is not null then
    perform internal.log_audit_event(p_actor, actor_role, event_name, 'patient_files', f.id::text);
  end if;
  return jsonb_build_object('fileId', f.id, 'key', f.object_key, 'mimeType', f.mime_type,
    'size', f.file_size, 'status', f.upload_status);
end $$;
revoke all on function public.patient_file_action(uuid, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.patient_file_action(uuid, text, uuid, jsonb) to service_role;
notify pgrst, 'reload schema';
