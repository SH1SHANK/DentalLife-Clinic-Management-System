-- DentalLife Hierarchical RBAC (super_admin, admin, staff), User Profiles & Avatars

-- 1. Authoritative public.users table
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 1 and 120),
  email text not null check (char_length(trim(email)) between 5 and 254),
  phone text,
  designation text,
  avatar_url text,
  role text not null check (role in ('super_admin', 'admin', 'staff')),
  status text not null default 'active' check (status in ('active', 'deactivated')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_login_at timestamptz
);

create unique index if not exists users_single_super_admin_idx
  on public.users (role)
  where role = 'super_admin';

create unique index if not exists users_lower_email_idx
  on public.users (lower(email));

create index if not exists users_role_status_idx
  on public.users (role, status);

drop trigger if exists set_users_updated_at on public.users;
create trigger set_users_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

create or replace function public.enforce_user_invariants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.email := lower(trim(new.email));
  new.full_name := trim(new.full_name);
  if new.phone is not null then
    new.phone := nullif(trim(new.phone), '');
  end if;
  if new.designation is not null then
    new.designation := nullif(trim(new.designation), '');
  end if;

  if new.role = 'super_admin' and new.email <> 'cloud.dentallife@gmail.com' then
    raise exception 'Only cloud.dentallife@gmail.com may hold the super_admin role';
  end if;

  if tg_op = 'UPDATE' and old.role = 'super_admin' then
    if new.role <> 'super_admin' or new.status <> 'active' then
      raise exception 'The Super Admin account cannot be demoted or deactivated';
    end if;
  end if;

  -- Prevent authenticated clients from modifying role, status, email, or id directly
  if tg_op = 'UPDATE'
     and coalesce(current_setting('request.jwt.claim.role', true), '') = 'authenticated' then
    if new.id is distinct from old.id
       or new.role is distinct from old.role
       or new.status is distinct from old.status
       or new.email is distinct from old.email then
      raise insufficient_privilege using message = 'Users cannot modify their role, status, email, or id';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists users_enforce_invariants on public.users;
create trigger users_enforce_invariants
  before insert or update on public.users
  for each row execute function public.enforce_user_invariants();

create or replace function public.prevent_super_admin_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'super_admin' then
    raise exception 'The Super Admin account cannot be deleted';
  end if;
  return old;
end;
$$;

drop trigger if exists users_prevent_super_admin_delete on public.users;
create trigger users_prevent_super_admin_delete
  before delete on public.users
  for each row execute function public.prevent_super_admin_delete();

-- 2. Align clinic_members with 3-role hierarchy (multiple admins, one super_admin)
drop index if exists public.clinic_members_single_active_admin_idx;
alter table public.clinic_members
  drop constraint if exists clinic_members_role_check;
alter table public.clinic_members
  add constraint clinic_members_role_check
  check (role in ('super_admin', 'admin', 'staff'));

create unique index if not exists clinic_members_single_super_admin_idx
  on public.clinic_members (clinic_id)
  where role = 'super_admin' and status = 'active';

create or replace function public.enforce_clinic_member_invariants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.email := lower(trim(new.email));
  new.full_name := trim(new.full_name);

  if new.role = 'super_admin' and new.email <> 'cloud.dentallife@gmail.com' then
    raise exception 'Only cloud.dentallife@gmail.com may hold the super_admin role';
  end if;

  if tg_op = 'UPDATE' and old.role = 'super_admin' and old.status = 'active' then
    if new.role <> 'super_admin' or new.status <> 'active' then
      raise exception 'The active Super Admin account cannot be demoted or deactivated';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.prevent_admin_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'super_admin' and old.status = 'active' then
    raise exception 'The active Super Admin membership cannot be deleted';
  end if;
  return old;
end;
$$;

-- 3. Safely migrate existing clinic_members and auth.users into public.users
-- Promote cloud.dentallife@gmail.com to super_admin if present
update public.clinic_members
set role = 'super_admin', status = 'active'
where lower(email) = 'cloud.dentallife@gmail.com';

insert into public.users (id, full_name, email, designation, role, status, created_at)
select
  m.user_id,
  m.full_name,
  lower(m.email),
  m.designation,
  case when lower(m.email) = 'cloud.dentallife@gmail.com' then 'super_admin' else m.role end,
  m.status,
  m.joined_at
from public.clinic_members m
on conflict (id) do update
  set role = excluded.role,
      status = excluded.status,
      email = excluded.email;

-- Provision existing verified dentist/super_admin accounts from auth.users if not yet in public.users
insert into public.users (id, full_name, email, designation, role, status)
select
  u.id,
  coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    case when lower(u.email) = 'cloud.dentallife@gmail.com' then 'Dr. DentalLife Super Admin' else 'Dr. DentalLife Admin' end),
  lower(u.email),
  case when lower(u.email) = 'cloud.dentallife@gmail.com' then 'Clinic Owner & Super Admin' else 'Clinic Administrator' end,
  case when lower(u.email) = 'cloud.dentallife@gmail.com' then 'super_admin' else 'admin' end,
  'active'
from auth.users u
where lower(u.email) = 'cloud.dentallife@gmail.com'
   or (u.raw_app_meta_data ->> 'role') = 'dentist'
on conflict (id) do nothing;

insert into public.clinic_members (clinic_id, user_id, full_name, email, designation, role, status)
select
  '00000000-0000-0000-0000-000000000001',
  u.id,
  u.full_name,
  u.email,
  u.designation,
  u.role,
  u.status
from public.users u
on conflict (user_id) do update
  set role = excluded.role,
      status = excluded.status,
      email = excluded.email;

-- 4. Update SECURITY DEFINER authorization helpers to use public.users
create or replace function public.is_active_clinic_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.status = 'active'
      and u.role in ('super_admin', 'admin', 'staff')
  );
$$;

create or replace function public.is_clinic_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.status = 'active'
      and u.role in ('super_admin', 'admin')
  );
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.status = 'active'
      and u.role = 'super_admin'
  );
$$;

drop function if exists public.current_clinic_access();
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
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_confirmed timestamptz;
  v_meta_name text;
  v_user record;
  v_req_status text;
begin
  if v_uid is null then
    return;
  end if;

  select lower(au.email), au.email_confirmed_at, nullif(trim(au.raw_user_meta_data ->> 'full_name'), '')
  into v_email, v_confirmed, v_meta_name
  from auth.users au
  where au.id = v_uid;

  -- Controlled bootstrap: if cloud.dentallife@gmail.com exists and is email-verified, ensure super_admin row
  if v_email = 'cloud.dentallife@gmail.com' and v_confirmed is not null then
    insert into public.users (id, full_name, email, designation, role, status)
    values (
      v_uid,
      coalesce(v_meta_name, 'Dr. DentalLife Super Admin'),
      v_email,
      'Clinic Owner & Super Admin',
      'super_admin',
      'active'
    )
    on conflict (id) do nothing;

    insert into public.clinic_members (clinic_id, user_id, full_name, email, designation, role, status)
    values (
      '00000000-0000-0000-0000-000000000001',
      v_uid,
      coalesce(v_meta_name, 'Dr. DentalLife Super Admin'),
      v_email,
      'Clinic Owner & Super Admin',
      'super_admin',
      'active'
    )
    on conflict (user_id) do nothing;
  end if;

  select u.id, u.role, u.status, u.full_name, u.email, u.phone, u.designation, u.avatar_url, u.last_login_at
  into v_user
  from public.users u
  where u.id = v_uid
  limit 1;

  if found then
    -- Keep email synced with auth.users after verified email change
    if v_email is not null and v_user.email is distinct from v_email then
      update public.users set email = v_email where id = v_uid;
      update public.clinic_members set email = v_email where user_id = v_uid;
      v_user.email := v_email;
    end if;

    if v_user.status = 'active' and (v_user.last_login_at is null or v_user.last_login_at < now() - interval '5 minutes') then
      update public.users set last_login_at = now() where id = v_uid;
    end if;

    return query select
      '00000000-0000-0000-0000-000000000001'::uuid,
      v_user.role,
      v_user.status,
      v_user.full_name,
      v_user.email,
      v_user.phone,
      v_user.designation,
      v_user.avatar_url,
      'approved'::text;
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

revoke all on function public.is_super_admin() from public, anon;
grant execute on function public.is_super_admin() to authenticated, service_role;

revoke all on function public.current_clinic_access() from public, anon;
grant execute on function public.current_clinic_access() to authenticated, service_role;

-- 5. RLS on public.users
alter table public.users enable row level security;
revoke all on public.users from public, anon, authenticated;
grant select, update on public.users to authenticated;
grant all on public.users to service_role;

drop policy if exists "Users can view own profile or admin views all" on public.users;
create policy "Users can view own profile or admin views all"
  on public.users
  for select
  to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_clinic_admin())
  );

drop policy if exists "Active users can update own profile" on public.users;
create policy "Active users can update own profile"
  on public.users
  for update
  to authenticated
  using (
    id = (select auth.uid())
    and (select public.is_active_clinic_member())
  )
  with check (
    id = (select auth.uid())
    and (select public.is_active_clinic_member())
  );

-- 6. Private Storage bucket for user avatars
insert into storage.buckets (id, name, public)
values ('user-avatars', 'user-avatars', false)
on conflict (id) do update set public = false;

drop policy if exists "Clinic members can read user avatars" on storage.objects;
create policy "Clinic members can read user avatars"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'user-avatars'
    and (select public.is_active_clinic_member())
  );

drop policy if exists "Users can upload own avatar" on storage.objects;
create policy "Users can upload own avatar"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'user-avatars'
    and (select public.is_active_clinic_member())
    and name ~* ('^' || (select auth.uid())::text || '/[0-9a-f-]+\.(jpg|jpeg|png|webp)$')
  );

drop policy if exists "Users can update own avatar" on storage.objects;
create policy "Users can update own avatar"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'user-avatars'
    and (select public.is_active_clinic_member())
    and name ~* ('^' || (select auth.uid())::text || '/[0-9a-f-]+\.(jpg|jpeg|png|webp)$')
  )
  with check (
    bucket_id = 'user-avatars'
    and (select public.is_active_clinic_member())
    and name ~* ('^' || (select auth.uid())::text || '/[0-9a-f-]+\.(jpg|jpeg|png|webp)$')
  );

drop policy if exists "Users can delete own avatar" on storage.objects;
create policy "Users can delete own avatar"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'user-avatars'
    and (select public.is_active_clinic_member())
    and name ~* ('^' || (select auth.uid())::text || '/[0-9a-f-]+\.(jpg|jpeg|png|webp)$')
  );
