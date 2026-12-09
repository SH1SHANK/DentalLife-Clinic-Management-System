-- Phase 2: Authoritative clinic_members RBAC, single-clinic invariants,
-- read-only current_clinic_access(), super-admin lifecycle, and column contraction.

-- 1) Enforce single-clinic invariant on clinics and clinic_members
alter table public.clinics
  drop constraint if exists clinics_single_clinic_id_check,
  add constraint clinics_single_clinic_id_check
    check (id = '00000000-0000-0000-0000-000000000001'::uuid);

alter table public.clinic_members
  drop constraint if exists clinic_members_single_clinic_id_check,
  add constraint clinic_members_single_clinic_id_check
    check (clinic_id = '00000000-0000-0000-0000-000000000001'::uuid);

-- 2) Reconcile any authorization discrepancies between public.users and public.clinic_members
insert into public.clinic_members (clinic_id, user_id, full_name, email, designation, role, status)
select
  '00000000-0000-0000-0000-000000000001'::uuid,
  u.id,
  u.full_name,
  u.email,
  u.designation,
  u.role,
  u.status
from public.users u
where not exists (
  select 1 from public.clinic_members cm where cm.user_id = u.id
);

-- Keep clinic_members authoritative if both exist
update public.clinic_members cm
set role = u.role,
    status = u.status
from public.users u
where cm.user_id = u.id
  and (cm.role is distinct from u.role or cm.status is distinct from u.status)
  and cm.updated_at < u.updated_at;

-- 3) Append-only audit log table in `internal` (created early for ownership transfer & admin actions)
create table if not exists internal.audit_logs (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_role text,
  action text not null check (btrim(action) <> ''),
  entity_type text not null check (btrim(entity_type) <> ''),
  entity_id text,
  metadata jsonb not null default '{}'::jsonb
);

alter table internal.audit_logs enable row level security;
revoke all on internal.audit_logs from public, anon, authenticated;

create index if not exists audit_logs_occurred_idx
  on internal.audit_logs (occurred_at desc);
create index if not exists audit_logs_entity_idx
  on internal.audit_logs (entity_type, entity_id, occurred_at desc);

create or replace function internal.log_audit_event(
  p_actor_id uuid,
  p_actor_role text,
  p_action text,
  p_entity_type text,
  p_entity_id text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into internal.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  values (p_actor_id, p_actor_role, p_action, p_entity_type, p_entity_id, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

revoke execute on function internal.log_audit_event(uuid, text, text, text, text, jsonb) from public, anon, authenticated;

-- 4) Authoritative internal authorization helpers reading from public.clinic_members
create or replace function internal.is_active_clinic_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.clinic_members cm
    where cm.user_id = (select auth.uid())
      and cm.clinic_id = '00000000-0000-0000-0000-000000000001'::uuid
      and cm.status = 'active'
      and cm.role in ('super_admin', 'admin', 'staff')
  );
$$;

create or replace function internal.is_clinic_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.clinic_members cm
    where cm.user_id = (select auth.uid())
      and cm.clinic_id = '00000000-0000-0000-0000-000000000001'::uuid
      and cm.status = 'active'
      and cm.role in ('super_admin', 'admin')
  );
$$;

create or replace function internal.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.clinic_members cm
    where cm.user_id = (select auth.uid())
      and cm.clinic_id = '00000000-0000-0000-0000-000000000001'::uuid
      and cm.status = 'active'
      and cm.role = 'super_admin'
  );
$$;

revoke execute on function internal.is_active_clinic_member() from public, anon;
revoke execute on function internal.is_clinic_admin() from public, anon;
revoke execute on function internal.is_super_admin() from public, anon;
grant execute on function internal.is_active_clinic_member() to authenticated, service_role;
grant execute on function internal.is_clinic_admin() to authenticated, service_role;
grant execute on function internal.is_super_admin() to authenticated, service_role;

-- 5) Update all public & storage RLS policies to use internal.is_*() and operation-specific policies
drop policy if exists "Clinic members access on patients" on public.patients;
create policy "Clinic members read patients"
  on public.patients for select to authenticated
  using ((select internal.is_active_clinic_member()));
create policy "Clinic members insert patients"
  on public.patients for insert to authenticated
  with check ((select internal.is_active_clinic_member()));
create policy "Clinic members update patients"
  on public.patients for update to authenticated
  using ((select internal.is_active_clinic_member()))
  with check ((select internal.is_active_clinic_member()));

drop policy if exists "Clinic members access on appointments" on public.appointments;
create policy "Clinic members read appointments"
  on public.appointments for select to authenticated
  using ((select internal.is_active_clinic_member()));
create policy "Clinic members insert appointments"
  on public.appointments for insert to authenticated
  with check ((select internal.is_active_clinic_member()));
create policy "Clinic members update appointments"
  on public.appointments for update to authenticated
  using ((select internal.is_active_clinic_member()))
  with check ((select internal.is_active_clinic_member()));

drop policy if exists "Clinic members access on visits" on public.visits;
create policy "Clinic members read visits"
  on public.visits for select to authenticated
  using ((select internal.is_active_clinic_member()));
create policy "Clinic members insert visits"
  on public.visits for insert to authenticated
  with check ((select internal.is_active_clinic_member()));
create policy "Clinic members update visits"
  on public.visits for update to authenticated
  using ((select internal.is_active_clinic_member()))
  with check ((select internal.is_active_clinic_member()));

drop policy if exists "Clinic members access on treatments" on public.treatments;
create policy "Clinic members read treatments"
  on public.treatments for select to authenticated
  using ((select internal.is_active_clinic_member()));
create policy "Clinic members insert treatments"
  on public.treatments for insert to authenticated
  with check ((select internal.is_active_clinic_member()));
create policy "Clinic members update treatments"
  on public.treatments for update to authenticated
  using ((select internal.is_active_clinic_member()))
  with check ((select internal.is_active_clinic_member()));

drop policy if exists "Clinic members access on patient_files" on public.patient_files;
create policy "Clinic members read patient_files"
  on public.patient_files for select to authenticated
  using ((select internal.is_active_clinic_member()));
create policy "Clinic members insert patient_files"
  on public.patient_files for insert to authenticated
  with check ((select internal.is_active_clinic_member()));

drop policy if exists "Admin can view access requests" on public.access_requests;
create policy "Admin can view access requests"
  on public.access_requests for select to authenticated
  using ((select internal.is_clinic_admin()));

drop policy if exists "Users can view own membership or admin views all" on public.clinic_members;
create policy "Users can view own membership or admin views all"
  on public.clinic_members for select to authenticated
  using ((user_id = (select auth.uid())) or (select internal.is_clinic_admin()));

drop policy if exists "Active clinic members can view clinic" on public.clinics;
create policy "Active clinic members can view clinic"
  on public.clinics for select to authenticated
  using ((select internal.is_active_clinic_member()));

drop policy if exists "Users can view own profile or admin views all" on public.users;
create policy "Users can view own profile or admin views all"
  on public.users for select to authenticated
  using ((id = (select auth.uid())) or (select internal.is_clinic_admin()));

drop policy if exists "Active users can update own profile" on public.users;
create policy "Active users can update own profile"
  on public.users for update to authenticated
  using ((id = (select auth.uid())) and (select internal.is_active_clinic_member()))
  with check ((id = (select auth.uid())) and (select internal.is_active_clinic_member()));

-- Update storage.objects policies to reference internal.is_active_clinic_member()
drop policy if exists "Clinic members can read patient files" on storage.objects;
create policy "Clinic members can read patient files"
  on storage.objects for select to authenticated
  using (bucket_id = 'patient-files' and (select internal.is_active_clinic_member()));

drop policy if exists "Clinic members can upload patient files" on storage.objects;
create policy "Clinic members can upload patient files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'patient-files'
    and (select internal.is_active_clinic_member())
    and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$'
  );

drop policy if exists "Clinic members can update patient files" on storage.objects;
drop policy if exists "Clinic members can delete patient files" on storage.objects;

drop policy if exists "Clinic members can read user avatars" on storage.objects;
create policy "Clinic members can read user avatars"
  on storage.objects for select to authenticated
  using (bucket_id = 'user-avatars' and (select internal.is_active_clinic_member()));

drop policy if exists "Users can upload own avatar" on storage.objects;
create policy "Users can upload own avatar"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'user-avatars'
    and (select internal.is_active_clinic_member())
    and name ~* ('^' || ((select auth.uid()))::text || '/[0-9a-f-]+\.(jpg|jpeg|png|webp)$')
  );

drop policy if exists "Users can update own avatar" on storage.objects;
create policy "Users can update own avatar"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'user-avatars'
    and (select internal.is_active_clinic_member())
    and name ~* ('^' || ((select auth.uid()))::text || '/[0-9a-f-]+\.(jpg|jpeg|png|webp)$')
  )
  with check (
    bucket_id = 'user-avatars'
    and (select internal.is_active_clinic_member())
    and name ~* ('^' || ((select auth.uid()))::text || '/[0-9a-f-]+\.(jpg|jpeg|png|webp)$')
  );

drop policy if exists "Users can delete own avatar" on storage.objects;
create policy "Users can delete own avatar"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'user-avatars'
    and (select internal.is_active_clinic_member())
    and name ~* ('^' || ((select auth.uid()))::text || '/[0-9a-f-]+\.(jpg|jpeg|png|webp)$')
  );

-- Drop legacy public helper functions now replaced by internal.*
drop function if exists public.is_active_clinic_member();
drop function if exists public.is_clinic_admin();
drop function if exists public.is_super_admin();

-- 6) Read-only current_clinic_access() + separate record_login_activity() + directory RPC
create or replace function public.current_clinic_access()
returns table (
  clinic_id uuid,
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

  select lower(au.email)
  into v_email
  from auth.users au
  where au.id = v_uid;

  if exists (
    select 1
    from public.clinic_members cm
    where cm.user_id = v_uid
      and cm.clinic_id = '00000000-0000-0000-0000-000000000001'::uuid
  ) then
    return query
    select
      cm.clinic_id,
      cm.role,
      cm.status as member_status,
      u.full_name,
      v_email as email,
      u.phone,
      u.designation,
      u.avatar_url,
      'approved'::text as access_request_status
    from public.clinic_members cm
    join public.users u on u.id = cm.user_id
    where cm.user_id = v_uid
      and cm.clinic_id = '00000000-0000-0000-0000-000000000001'::uuid
    limit 1;
    return;
  end if;

  select ar.status into v_req_status
  from public.access_requests ar
  where lower(ar.email) = v_email
  order by ar.requested_at desc
  limit 1;

  return query select
    null::uuid,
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

revoke execute on function public.current_clinic_access() from public, anon;
grant execute on function public.current_clinic_access() to authenticated, service_role;

create or replace function public.record_login_activity()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    return;
  end if;

  update public.users u
  set last_login_at = now()
  where u.id = v_uid
    and exists (
      select 1
      from public.clinic_members cm
      where cm.user_id = v_uid
        and cm.clinic_id = '00000000-0000-0000-0000-000000000001'::uuid
        and cm.status = 'active'
    )
    and (u.last_login_at is null or u.last_login_at < now() - interval '5 minutes');
end;
$$;

revoke execute on function public.record_login_activity() from public, anon;
grant execute on function public.record_login_activity() to authenticated;

create or replace function public.list_clinic_directory()
returns table (
  id uuid,
  full_name text,
  email text,
  phone text,
  designation text,
  avatar_url text,
  role text,
  status text,
  created_at timestamptz,
  last_login_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not internal.is_clinic_admin() then
    raise insufficient_privilege using message = 'Administrator access required';
  end if;

  return query
  select
    u.id,
    u.full_name,
    lower(au.email) as email,
    u.phone,
    u.designation,
    u.avatar_url,
    cm.role,
    cm.status,
    u.created_at,
    u.last_login_at
  from public.clinic_members cm
  join public.users u on u.id = cm.user_id
  join auth.users au on au.id = cm.user_id
  where cm.clinic_id = '00000000-0000-0000-0000-000000000001'::uuid
  order by u.created_at asc;
end;
$$;

revoke execute on function public.list_clinic_directory() from public, anon;
grant execute on function public.list_clinic_directory() to authenticated;

-- 7) Controlled Super-Admin bootstrap, ownership transfer, and emergency recovery
create or replace function internal.bootstrap_super_admin(
  p_user_id uuid,
  p_full_name text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_confirmed timestamptz;
  v_meta_name text;
begin
  select lower(au.email), au.email_confirmed_at, nullif(btrim(au.raw_user_meta_data ->> 'full_name'), '')
  into v_email, v_confirmed, v_meta_name
  from auth.users au
  where au.id = p_user_id;

  if v_email is null or v_confirmed is null then
    raise exception 'Verified auth user required for super_admin provisioning';
  end if;

  if exists (
    select 1 from public.clinic_members
    where clinic_id = '00000000-0000-0000-0000-000000000001'::uuid
      and role = 'super_admin'
      and status = 'active'
      and user_id <> p_user_id
  ) then
    raise exception 'An active super_admin already exists';
  end if;

  insert into public.users (id, full_name, email, designation, role, status)
  values (
    p_user_id,
    coalesce(nullif(btrim(p_full_name), ''), v_meta_name, 'Dr. DentalLife Super Admin'),
    v_email,
    'Clinic Owner & Super Admin',
    'super_admin',
    'active'
  )
  on conflict (id) do update
  set full_name = coalesce(nullif(btrim(p_full_name), ''), public.users.full_name);

  perform set_config('dentallife.allow_super_admin_transfer', 'on', true);

  insert into public.clinic_members (clinic_id, user_id, full_name, email, designation, role, status)
  values (
    '00000000-0000-0000-0000-000000000001'::uuid,
    p_user_id,
    coalesce(nullif(btrim(p_full_name), ''), v_meta_name, 'Dr. DentalLife Super Admin'),
    v_email,
    'Clinic Owner & Super Admin',
    'super_admin',
    'active'
  )
  on conflict (user_id) do update
  set role = 'super_admin',
      status = 'active',
      deactivated_at = null,
      deactivated_by = null;

  perform internal.log_audit_event(
    p_user_id,
    'super_admin',
    'super_admin_bootstrapped',
    'clinic_members',
    p_user_id::text,
    jsonb_build_object('email', v_email)
  );
end;
$$;

revoke execute on function internal.bootstrap_super_admin(uuid, text) from public, anon, authenticated;
grant execute on function internal.bootstrap_super_admin(uuid, text) to service_role;

-- Provision cloud.dentallife@gmail.com if already verified in auth.users
do $$
declare
  v_owner_id uuid;
begin
  select id into v_owner_id
  from auth.users
  where lower(email) = 'cloud.dentallife@gmail.com'
    and email_confirmed_at is not null
  limit 1;

  if v_owner_id is not null then
    perform internal.bootstrap_super_admin(v_owner_id, null);
  end if;
end;
$$;

create or replace function public.transfer_super_admin_ownership(p_target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := (select auth.uid());
  v_caller_row public.clinic_members%rowtype;
  v_target_row public.clinic_members%rowtype;
  v_target_confirmed timestamptz;
begin
  if v_caller_id is null or not internal.is_super_admin() then
    raise insufficient_privilege using message = 'Only the active Super Admin can transfer ownership';
  end if;

  if p_target_user_id is null or p_target_user_id = v_caller_id then
    raise exception 'Select a different active clinic member as the new Super Admin';
  end if;

  -- Deterministic lock order to avoid deadlocks
  if v_caller_id < p_target_user_id then
    select * into v_caller_row from public.clinic_members where user_id = v_caller_id for update;
    select * into v_target_row from public.clinic_members where user_id = p_target_user_id for update;
  else
    select * into v_target_row from public.clinic_members where user_id = p_target_user_id for update;
    select * into v_caller_row from public.clinic_members where user_id = v_caller_id for update;
  end if;

  if v_caller_row.role <> 'super_admin' or v_caller_row.status <> 'active' then
    raise insufficient_privilege using message = 'Caller is no longer the active Super Admin';
  end if;

  if v_target_row.id is null or v_target_row.status <> 'active' then
    raise exception 'Target member must be active to receive Super Admin ownership';
  end if;

  select email_confirmed_at into v_target_confirmed
  from auth.users
  where id = p_target_user_id;

  if v_target_confirmed is null then
    raise exception 'Target user must have a verified email before receiving ownership';
  end if;

  perform set_config('dentallife.allow_super_admin_transfer', 'on', true);

  update public.clinic_members
  set role = 'admin'
  where user_id = v_caller_id;

  update public.clinic_members
  set role = 'super_admin'
  where user_id = p_target_user_id;

  perform internal.log_audit_event(
    v_caller_id,
    'super_admin',
    'super_admin_ownership_transferred',
    'clinic_members',
    p_target_user_id::text,
    jsonb_build_object('previous_owner_id', v_caller_id, 'new_owner_id', p_target_user_id)
  );
end;
$$;

revoke execute on function public.transfer_super_admin_ownership(uuid) from public, anon;
grant execute on function public.transfer_super_admin_ownership(uuid) to authenticated;

create or replace function internal.recover_super_admin(p_target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_confirmed timestamptz;
begin
  select email_confirmed_at into v_confirmed
  from auth.users
  where id = p_target_user_id;

  if v_confirmed is null then
    raise exception 'Target user must exist with a verified email';
  end if;

  perform set_config('dentallife.allow_super_admin_transfer', 'on', true);

  update public.clinic_members
  set role = 'admin'
  where clinic_id = '00000000-0000-0000-0000-000000000001'::uuid
    and role = 'super_admin'
    and user_id <> p_target_user_id;

  update public.clinic_members
  set role = 'super_admin',
      status = 'active',
      deactivated_at = null,
      deactivated_by = null
  where user_id = p_target_user_id;

  if not found then
    raise exception 'Target user is not a clinic member';
  end if;

  perform internal.log_audit_event(
    null,
    'service_role',
    'super_admin_emergency_recovered',
    'clinic_members',
    p_target_user_id::text,
    '{}'::jsonb
  );
end;
$$;

revoke execute on function internal.recover_super_admin(uuid) from public, anon, authenticated;
grant execute on function internal.recover_super_admin(uuid) to service_role;

-- 8) Harden clinic_members invariants (no hardcoded email; protect active super_admin)
create or replace function public.enforce_clinic_member_invariants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_transfer_allowed boolean := current_setting('dentallife.allow_super_admin_transfer', true) = 'on';
begin
  if new.role = 'super_admin' and new.status <> 'active' then
    raise exception 'A Super Admin membership must remain active';
  end if;

  if tg_op = 'UPDATE' and old.role = 'super_admin' and old.status = 'active' and not v_transfer_allowed then
    if new.role <> 'super_admin' or new.status <> 'active' then
      raise exception 'The active Super Admin account cannot be demoted or deactivated directly; use ownership transfer';
    end if;
  end if;

  if tg_op = 'INSERT' and new.role = 'super_admin' and not v_transfer_allowed then
    if exists (
      select 1 from public.clinic_members
      where clinic_id = new.clinic_id
        and role = 'super_admin'
        and status = 'active'
    ) then
      raise exception 'An active Super Admin already exists';
    end if;
  end if;

  return new;
end;
$$;

-- 9) Contract duplicated columns from public.users and public.clinic_members
drop trigger if exists users_enforce_invariants on public.users;
drop trigger if exists users_prevent_super_admin_delete on public.users;
drop function if exists public.enforce_user_invariants();
drop function if exists public.prevent_super_admin_delete();

drop index if exists public.users_lower_email_idx;
drop index if exists public.users_role_status_idx;
drop index if exists public.users_single_super_admin_idx;
drop index if exists public.clinic_members_lower_email_idx;

alter table public.users
  drop constraint if exists users_email_check,
  drop constraint if exists users_role_check,
  drop constraint if exists users_status_check,
  drop column if exists email,
  drop column if exists role,
  drop column if exists status;

alter table public.clinic_members
  drop constraint if exists clinic_members_email_check,
  drop constraint if exists clinic_members_full_name_check,
  drop column if exists full_name,
  drop column if exists email,
  drop column if exists designation;

create or replace function internal.enforce_user_profile_invariants()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.full_name := btrim(new.full_name);
  if new.phone is not null then
    new.phone := nullif(btrim(new.phone), '');
  end if;
  if new.designation is not null then
    new.designation := nullif(btrim(new.designation), '');
  end if;
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id then
      raise exception 'User ID is immutable';
    end if;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

revoke execute on function internal.enforce_user_profile_invariants() from public, anon, authenticated;

create trigger users_enforce_profile_invariants
  before insert or update on public.users
  for each row execute function internal.enforce_user_profile_invariants();

-- Ensure clinic_members has a covering index on (role, status)
create index if not exists clinic_members_role_status_idx
  on public.clinic_members (role, status);
