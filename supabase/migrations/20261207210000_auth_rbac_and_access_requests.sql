-- DentalLife Auth, RBAC, Clinic Membership & Access Requests
-- Roles: exactly 'admin' (single Main Admin: cloud.dentallife@gmail.com) and 'staff'.

-- 1. Single clinic table
create table if not exists public.clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_clinics_updated_at on public.clinics;
create trigger set_clinics_updated_at
  before update on public.clinics
  for each row execute function public.set_updated_at();

insert into public.clinics (id, name)
values ('00000000-0000-0000-0000-000000000001', 'DentalLife Clinic')
on conflict (id) do nothing;

-- 2. Clinic members table (authoritative source of role & activation status)
create table if not exists public.clinic_members (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade default '00000000-0000-0000-0000-000000000001',
  user_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) > 0),
  email text not null check (char_length(trim(email)) > 0),
  designation text,
  role text not null check (role in ('admin', 'staff')),
  status text not null default 'active' check (status in ('active', 'deactivated')),
  joined_at timestamptz not null default now(),
  deactivated_at timestamptz,
  deactivated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id),
  unique (clinic_id, user_id)
);

create unique index if not exists clinic_members_single_active_admin_idx
  on public.clinic_members (clinic_id)
  where role = 'admin' and status = 'active';

create unique index if not exists clinic_members_lower_email_idx
  on public.clinic_members (lower(email));

drop trigger if exists set_clinic_members_updated_at on public.clinic_members;
create trigger set_clinic_members_updated_at
  before update on public.clinic_members
  for each row execute function public.set_updated_at();

-- Enforce single Main Admin invariant at the database level
create or replace function public.enforce_clinic_member_invariants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.email := lower(trim(new.email));
  new.full_name := trim(new.full_name);

  if new.role = 'admin' and new.email <> 'cloud.dentallife@gmail.com' then
    raise exception 'Only cloud.dentallife@gmail.com may hold the admin role';
  end if;

  if tg_op = 'UPDATE' and old.role = 'admin' and old.status = 'active' then
    if new.role <> 'admin' or new.status <> 'active' then
      raise exception 'The active Main Admin account cannot be demoted or deactivated';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists clinic_members_enforce_invariants on public.clinic_members;
create trigger clinic_members_enforce_invariants
  before insert or update on public.clinic_members
  for each row execute function public.enforce_clinic_member_invariants();

create or replace function public.prevent_admin_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'admin' and old.status = 'active' then
    raise exception 'The active Main Admin membership cannot be deleted';
  end if;
  return old;
end;
$$;

drop trigger if exists clinic_members_prevent_admin_delete on public.clinic_members;
create trigger clinic_members_prevent_admin_delete
  before delete on public.clinic_members
  for each row execute function public.prevent_admin_delete();

-- 3. Access requests table
create table if not exists public.access_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade default '00000000-0000-0000-0000-000000000001',
  full_name text not null check (char_length(trim(full_name)) between 2 and 120),
  email text not null check (char_length(trim(email)) between 5 and 254),
  designation text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  rejection_reason text
);

create unique index if not exists access_requests_pending_email_idx
  on public.access_requests (lower(email))
  where status = 'pending';

create index if not exists access_requests_status_requested_idx
  on public.access_requests (status, requested_at desc);

create or replace function public.normalize_access_request()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email := lower(trim(new.email));
  new.full_name := trim(new.full_name);
  if new.designation is not null then
    new.designation := nullif(trim(new.designation), '');
  end if;
  return new;
end;
$$;

drop trigger if exists access_requests_normalize on public.access_requests;
create trigger access_requests_normalize
  before insert or update on public.access_requests
  for each row execute function public.normalize_access_request();

-- 4. Provision existing Main Admin (cloud.dentallife@gmail.com) if already in auth.users
insert into public.clinic_members (clinic_id, user_id, full_name, email, designation, role, status)
select
  '00000000-0000-0000-0000-000000000001',
  u.id,
  coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), 'Dr. DentalLife Admin'),
  lower(u.email),
  'Clinic Administrator',
  'admin',
  'active'
from auth.users u
where lower(u.email) = 'cloud.dentallife@gmail.com'
on conflict (user_id) do update
  set role = 'admin',
      status = 'active',
      email = lower(excluded.email);

-- 5. SECURITY DEFINER authorization helpers
create or replace function public.is_active_clinic_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.clinic_members m
    where m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role in ('admin', 'staff')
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
    from public.clinic_members m
    where m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role = 'admin'
  );
$$;

-- Resolve current user's membership or access request status for session restoration
create or replace function public.current_clinic_access()
returns table (
  clinic_id uuid,
  role text,
  member_status text,
  full_name text,
  email text,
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
  v_member record;
  v_req_status text;
begin
  if v_uid is null then
    return;
  end if;

  select m.clinic_id, m.role, m.status, m.full_name, m.email
  into v_member
  from public.clinic_members m
  where m.user_id = v_uid
  limit 1;

  if found then
    return query select
      v_member.clinic_id,
      v_member.role,
      v_member.status,
      v_member.full_name,
      v_member.email,
      'approved'::text;
    return;
  end if;

  select lower(u.email) into v_email
  from auth.users u
  where u.id = v_uid;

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
    coalesce(v_req_status, 'none');
end;
$$;

revoke all on function public.is_active_clinic_member() from public, anon;
grant execute on function public.is_active_clinic_member() to authenticated, service_role;

revoke all on function public.is_clinic_admin() from public, anon;
grant execute on function public.is_clinic_admin() to authenticated, service_role;

revoke all on function public.current_clinic_access() from public, anon;
grant execute on function public.current_clinic_access() to authenticated, service_role;

-- 6. RLS on clinics, clinic_members, and access_requests
alter table public.clinics enable row level security;
alter table public.clinic_members enable row level security;
alter table public.access_requests enable row level security;

revoke all on public.clinics, public.clinic_members, public.access_requests from public, anon, authenticated;
grant select on public.clinics to authenticated;
grant select on public.clinic_members to authenticated;
grant select on public.access_requests to authenticated;
grant all on public.clinics, public.clinic_members, public.access_requests to service_role;

drop policy if exists "Active clinic members can view clinic" on public.clinics;
create policy "Active clinic members can view clinic"
  on public.clinics
  for select
  to authenticated
  using ((select public.is_active_clinic_member()));

drop policy if exists "Users can view own membership or admin views all" on public.clinic_members;
create policy "Users can view own membership or admin views all"
  on public.clinic_members
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.is_clinic_admin())
  );

drop policy if exists "Admin can view access requests" on public.access_requests;
create policy "Admin can view access requests"
  on public.access_requests
  for select
  to authenticated
  using ((select public.is_clinic_admin()));

-- 7. Update clinical table & storage RLS policies to enforce active clinic membership
drop policy if exists "Dentist access on patients" on public.patients;
create policy "Clinic members access on patients"
  on public.patients
  for all
  to authenticated
  using ((select public.is_active_clinic_member()))
  with check ((select public.is_active_clinic_member()));

drop policy if exists "Dentist access on appointments" on public.appointments;
create policy "Clinic members access on appointments"
  on public.appointments
  for all
  to authenticated
  using ((select public.is_active_clinic_member()))
  with check ((select public.is_active_clinic_member()));

drop policy if exists "Dentist access on visits" on public.visits;
create policy "Clinic members access on visits"
  on public.visits
  for all
  to authenticated
  using ((select public.is_active_clinic_member()))
  with check ((select public.is_active_clinic_member()));

drop policy if exists "Dentist access on treatments" on public.treatments;
create policy "Clinic members access on treatments"
  on public.treatments
  for all
  to authenticated
  using ((select public.is_active_clinic_member()))
  with check ((select public.is_active_clinic_member()));

drop policy if exists "Dentist access on patient_files" on public.patient_files;
create policy "Clinic members access on patient_files"
  on public.patient_files
  for all
  to authenticated
  using ((select public.is_active_clinic_member()))
  with check ((select public.is_active_clinic_member()));

drop policy if exists "Dentist can read patient files" on storage.objects;
create policy "Clinic members can read patient files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'patient-files'
    and (select public.is_active_clinic_member())
  );

drop policy if exists "Dentist can upload patient files" on storage.objects;
create policy "Clinic members can upload patient files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'patient-files'
    and (select public.is_active_clinic_member())
    and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$'
  );

drop policy if exists "Dentist can update patient files" on storage.objects;
create policy "Clinic members can update patient files"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'patient-files'
    and (select public.is_active_clinic_member())
  )
  with check (
    bucket_id = 'patient-files'
    and (select public.is_active_clinic_member())
    and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$'
  );

drop policy if exists "Dentist can delete patient files" on storage.objects;
create policy "Clinic members can delete patient files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'patient-files'
    and (select public.is_active_clinic_member())
  );
