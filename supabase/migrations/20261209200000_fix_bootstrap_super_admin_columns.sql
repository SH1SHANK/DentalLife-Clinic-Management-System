-- Phase 8: Update internal.bootstrap_super_admin() to match contracted
-- public.users and public.clinic_members schemas.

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

  insert into public.users (id, full_name, designation)
  values (
    p_user_id,
    coalesce(nullif(btrim(p_full_name), ''), v_meta_name, 'Dr. DentalLife Super Admin'),
    'Clinic Owner & Super Admin'
  )
  on conflict (id) do update
  set full_name = coalesce(nullif(btrim(p_full_name), ''), public.users.full_name);

  perform set_config('dentallife.allow_super_admin_transfer', 'on', true);

  insert into public.clinic_members (clinic_id, user_id, role, status)
  values (
    '00000000-0000-0000-0000-000000000001'::uuid,
    p_user_id,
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
