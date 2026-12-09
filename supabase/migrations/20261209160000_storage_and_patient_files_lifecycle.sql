-- Phase 4: Storage bucket limits, MIME allowlists, patient_files lifecycle,
-- safe UUID-guarded storage RLS, and controlled file-deletion RPCs.

-- 1) Configure bucket-level file size limits and MIME allowlists
update storage.buckets
set file_size_limit = 10485760, -- 10 MiB
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
where id = 'patient-files';

update storage.buckets
set file_size_limit = 2097152, -- 2 MiB
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'user-avatars';

-- 2) Extend public.patient_files with uploader attribution and lifecycle state
alter table public.patient_files
  add column if not exists uploaded_by uuid references auth.users(id) on delete set null default auth.uid(),
  add column if not exists upload_status text not null default 'finalized'
    check (upload_status in ('staged', 'finalized', 'archived')),
  add column if not exists finalized_at timestamptz,
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references auth.users(id) on delete set null;

update public.patient_files
set finalized_at = coalesce(finalized_at, created_at)
where upload_status = 'finalized' and finalized_at is null;

-- Update authenticated INSERT grant to allow setting upload_status ('staged' or 'finalized')
revoke insert on public.patient_files from authenticated;
grant insert (patient_id, visit_id, category, original_file_name, storage_path, mime_type, file_size, description, upload_status)
  on public.patient_files to authenticated;

create or replace function internal.enforce_patient_file_invariants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.patients p where p.id = new.patient_id and p.archived_at is not null) then
      raise exception 'Cannot attach files to an archived patient';
    end if;

    -- Prevent forged uploader attribution
    new.uploaded_by := v_uid;

    if new.storage_path !~* ('^' || new.patient_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|pdf)$') then
      raise exception 'Invalid patient file storage path';
    end if;

    if new.upload_status = 'archived' then
      raise exception 'New patient files cannot be inserted as archived';
    end if;

    if new.upload_status = 'finalized' then
      new.finalized_at := coalesce(new.finalized_at, now());
    else
      new.finalized_at := null;
    end if;

    return new;
  end if;

  new.created_at := old.created_at;
  new.uploaded_by := old.uploaded_by;
  new.patient_id := old.patient_id;
  new.storage_path := old.storage_path;
  return new;
end;
$$;

revoke execute on function internal.enforce_patient_file_invariants() from public, anon, authenticated;

drop trigger if exists patient_files_enforce_invariants on public.patient_files;
create trigger patient_files_enforce_invariants
  before insert or update on public.patient_files
  for each row execute function internal.enforce_patient_file_invariants();

-- Update patient_files SELECT policy to hide archived files from non-admins
drop policy if exists "Clinic members read patient_files" on public.patient_files;
create policy "Clinic members read patient_files"
  on public.patient_files for select to authenticated
  using (
    (select internal.is_active_clinic_member())
    and (upload_status <> 'archived' or (select internal.is_clinic_admin()))
  );

-- 3) Controlled patient-file lifecycle RPCs
create or replace function public.finalize_patient_file(p_file_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.patient_files%rowtype;
begin
  if not internal.is_active_clinic_member() then
    raise insufficient_privilege using message = 'Active clinic membership required';
  end if;

  select * into v_row from public.patient_files where id = p_file_id for update;
  if not found then
    raise exception 'Patient file not found';
  end if;
  if v_row.upload_status = 'archived' then
    raise exception 'Archived files cannot be finalized';
  end if;

  update public.patient_files
  set upload_status = 'finalized',
      finalized_at = coalesce(finalized_at, now())
  where id = p_file_id;
end;
$$;

revoke execute on function public.finalize_patient_file(uuid) from public, anon;
grant execute on function public.finalize_patient_file(uuid) to authenticated;

create or replace function public.delete_own_unfinalized_patient_file(p_file_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.patient_files%rowtype;
begin
  if not internal.is_active_clinic_member() then
    raise insufficient_privilege using message = 'Active clinic membership required';
  end if;

  select * into v_row from public.patient_files where id = p_file_id for update;
  if not found then
    raise exception 'Patient file not found';
  end if;

  if v_row.uploaded_by is distinct from v_uid then
    raise insufficient_privilege using message = 'You can only remove your own unfinalized uploads';
  end if;

  if v_row.upload_status <> 'staged' then
    raise insufficient_privilege using message = 'Finalized clinical files can only be removed by an administrator';
  end if;

  delete from public.patient_files where id = p_file_id;

  perform internal.log_audit_event(
    v_uid,
    case when internal.is_super_admin() then 'super_admin' when internal.is_clinic_admin() then 'admin' else 'staff' end,
    'patient_file_unfinalized_deleted',
    'patient_files',
    p_file_id::text,
    jsonb_build_object('patient_id', v_row.patient_id)
  );

  return v_row.storage_path;
end;
$$;

revoke execute on function public.delete_own_unfinalized_patient_file(uuid) from public, anon;
grant execute on function public.delete_own_unfinalized_patient_file(uuid) to authenticated;

create or replace function public.archive_patient_file(
  p_file_id uuid,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.patient_files%rowtype;
begin
  if not internal.is_clinic_admin() then
    raise insufficient_privilege using message = 'Administrator access required';
  end if;

  select * into v_row from public.patient_files where id = p_file_id for update;
  if not found then
    raise exception 'Patient file not found';
  end if;

  update public.patient_files
  set upload_status = 'archived',
      archived_at = now(),
      archived_by = v_uid
  where id = p_file_id;

  perform internal.log_audit_event(
    v_uid,
    case when internal.is_super_admin() then 'super_admin' else 'admin' end,
    'patient_file_archived',
    'patient_files',
    p_file_id::text,
    jsonb_build_object('patient_id', v_row.patient_id, 'reason', nullif(btrim(p_reason), ''))
  );
end;
$$;

revoke execute on function public.archive_patient_file(uuid, text) from public, anon;
grant execute on function public.archive_patient_file(uuid, text) to authenticated;

create or replace function public.delete_patient_file_admin(
  p_file_id uuid,
  p_reason text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.patient_files%rowtype;
begin
  if not internal.is_clinic_admin() then
    raise insufficient_privilege using message = 'Administrator access required';
  end if;

  select * into v_row from public.patient_files where id = p_file_id for update;
  if not found then
    raise exception 'Patient file not found';
  end if;

  delete from public.patient_files where id = p_file_id;

  perform internal.log_audit_event(
    v_uid,
    case when internal.is_super_admin() then 'super_admin' else 'admin' end,
    'patient_file_deleted',
    'patient_files',
    p_file_id::text,
    jsonb_build_object('patient_id', v_row.patient_id, 'reason', nullif(btrim(p_reason), ''))
  );

  return v_row.storage_path;
end;
$$;

revoke execute on function public.delete_patient_file_admin(uuid, text) from public, anon;
grant execute on function public.delete_patient_file_admin(uuid, text) to authenticated;

-- 4) Harden storage.objects RLS for patient-files (safe UUID regex guard + metadata binding)
drop policy if exists "Clinic members can read patient files" on storage.objects;
create policy "Clinic members can read patient files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'patient-files'
    and (select internal.is_active_clinic_member())
    and exists (
      select 1
      from public.patient_files pf
      where pf.storage_path = name
        and (pf.upload_status <> 'archived' or (select internal.is_clinic_admin()))
    )
  );

drop policy if exists "Clinic members can upload patient files" on storage.objects;
create policy "Clinic members can upload patient files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'patient-files'
    and (select internal.is_active_clinic_member())
    and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|pdf)$'
    and exists (
      select 1
      from public.patients p
      where p.id = case
          when name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
          then (split_part(name, '/', 1))::uuid
          else null::uuid
        end
        and p.archived_at is null
    )
  );

drop policy if exists "Authorized patient file object delete" on storage.objects;
create policy "Authorized patient file object delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'patient-files'
    and (
      (select internal.is_clinic_admin())
      or (
        (select internal.is_active_clinic_member())
        and (
          not exists (
            select 1 from public.patient_files pf where pf.storage_path = name
          )
          or exists (
            select 1
            from public.patient_files pf
            where pf.storage_path = name
              and pf.uploaded_by = (select auth.uid())
              and pf.upload_status = 'staged'
          )
        )
      )
    )
  );
