-- Auth and membership share PostgreSQL. Keep ban persistence in the status transaction.
do $$
begin
  if not has_column_privilege(current_user, 'auth.users', 'banned_until', 'UPDATE') then
    raise exception 'Administrative status transactions require UPDATE on auth.users.banned_until';
  end if;
end;
$$;

alter table public.access_requests
  add column approved_user_id uuid references auth.users(id) on delete set null;

create table internal.staff_provisioning (
  email text primary key,
  id uuid not null unique default gen_random_uuid(),
  request_id uuid references public.access_requests(id) on delete cascade,
  full_name text not null,
  designation text,
  direct boolean not null,
  created_at timestamptz not null default clock_timestamp(),
  invite_lease_until timestamptz,
  completed_user_id uuid references auth.users(id) on delete cascade,
  invited boolean not null default false
);
alter table internal.staff_provisioning enable row level security;
revoke all on internal.staff_provisioning from public, anon, authenticated, service_role;

-- The clinic row serializes the review and staff-write protocol. Member pairs are
-- locked in the ownership-transfer UUID order, before locking the target Auth row.
create function internal.lock_administrative_clinic()
returns void language plpgsql set search_path = '' as $$
begin
  perform internal.assert_service_role();
  perform 1 from public.clinics
    where id = '00000000-0000-0000-0000-000000000001' for update;
  if not found then raise exception 'Clinic configuration missing'; end if;
end;
$$;

create function internal.lock_clinic_actor(p_actor uuid, p_target uuid, p_admin boolean)
returns text language plpgsql set search_path = '' as $$
declare
  v_role text;
begin
  perform 1 from public.clinic_members
    where clinic_id = '00000000-0000-0000-0000-000000000001'
      and user_id in (p_actor, p_target)
    order by user_id for update;

  select m.role into v_role from public.clinic_members m
  join auth.users u on u.id = m.user_id
  where m.user_id = p_actor and m.clinic_id = '00000000-0000-0000-0000-000000000001'
    and m.status = 'active' and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= clock_timestamp());
  if v_role is null or (p_admin and v_role not in ('admin', 'super_admin')) then
    raise sqlstate 'PT403' using message = 'Active clinic authorization required.';
  end if;
  return v_role;
end;
$$;

create function internal.staff_auth_id(p_email text)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_ids uuid[];
begin
  select array_agg(id) into v_ids
    from auth.users where lower(email) = p_email and deleted_at is null;
  if cardinality(v_ids) > 1 then
    raise sqlstate 'PT409' using message = 'More than one Auth identity matches this email.';
  end if;
  return v_ids[1];
end;
$$;

create function public.admin_change_staff(
  p_actor_id uuid, p_target_id uuid, p_action text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor text;
  v_target public.clinic_members%rowtype;
  v_next text;
  v_now timestamptz;
  v_rows integer;
  v_changed boolean := false;
begin
  perform internal.lock_administrative_clinic();
  v_actor := internal.lock_clinic_actor(p_actor_id, p_target_id, true);
  select * into v_target from public.clinic_members
    where clinic_id = '00000000-0000-0000-0000-000000000001' and user_id = p_target_id;
  if not found then raise sqlstate 'PT404' using message = 'User not found.'; end if;
  if v_target.role = 'super_admin' then
    raise sqlstate 'PT400' using message = 'The Super Admin account cannot be modified or deactivated.';
  end if;
  if p_target_id = p_actor_id then
    raise sqlstate 'PT400' using message = 'You cannot modify your own role or account status.';
  end if;

  if p_action in ('promote_to_admin', 'demote_to_staff') then
    if v_actor <> 'super_admin' then
      raise sqlstate 'PT403' using message = 'Super Admin access required';
    end if;
    v_next := case p_action when 'promote_to_admin' then 'admin' else 'staff' end;
    if v_target.role is distinct from v_next then
      update public.clinic_members set role = v_next where id = v_target.id;
      perform internal.log_audit_event(p_actor_id, v_actor, 'staff_role_changed',
        'clinic_members', p_target_id::text, jsonb_build_object('from', v_target.role, 'to', v_next));
    end if;
    return jsonb_build_object('updated', true, 'role', v_next);
  end if;

  if p_action is null or p_action not in ('deactivate', 'reactivate') then
    raise sqlstate 'PT400' using message = 'Valid action and user ID are required.';
  end if;
  if v_target.role = 'admin' and v_actor <> 'super_admin' then
    raise sqlstate 'PT403' using message = 'Only Super Admin can deactivate or reactivate Admin accounts.';
  end if;
  v_now := clock_timestamp();
  v_next := case p_action when 'deactivate' then 'deactivated' else 'active' end;

  if v_next = 'deactivated' and v_target.status <> v_next then
    update public.clinic_members set status = v_next, deactivated_at = v_now,
      deactivated_by = p_actor_id where id = v_target.id;
    v_changed := true;
  end if;

  -- Keep the existing duration and preserve an already longer Auth ban.
  update auth.users
    set banned_until = case when v_next = 'deactivated'
      then greatest(banned_until, v_now + interval '876000 hours') else null end
  where id = p_target_id and deleted_at is null
    and (case when v_next = 'deactivated'
      then banned_until is null or banned_until <= v_now or v_target.status <> v_next
      else banned_until is not null end);
  get diagnostics v_rows = row_count;
  v_changed := v_changed or v_rows > 0;
  if not exists (select 1 from auth.users where id = p_target_id and deleted_at is null) then
    raise sqlstate 'PT409' using message = 'The member has no usable Auth account.';
  end if;

  if v_next = 'active' and v_target.status <> v_next then
    update public.clinic_members set status = v_next, deactivated_at = null,
      deactivated_by = null where id = v_target.id;
    v_changed := true;
  end if;

  -- Only a real transition is auditable; a repeated call must not fabricate one.
  if v_changed then
    perform internal.log_audit_event(p_actor_id, v_actor,
      case v_next when 'active' then 'staff_reactivated' else 'staff_deactivated' end,
      'clinic_members', p_target_id::text,
      jsonb_build_object('from', v_target.status, 'to', v_next, 'auth_ban_synchronized', true));
  end if;
  return jsonb_build_object('updated', true, 'status', v_next);
end;
$$;

create function public.admin_prepare_staff(
  p_actor_id uuid, p_request_id uuid default null, p_email text default null,
  p_full_name text default null, p_designation text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor text;
  v_row public.access_requests%rowtype;
  v_claim internal.staff_provisioning%rowtype;
  v_email text := lower(btrim(p_email));
  v_user uuid;
  v_status text;
  v_auth_banned boolean;
  v_send_invite boolean := false;
  v_is_direct boolean := p_request_id is null;
begin
  perform internal.lock_administrative_clinic();
  v_actor := internal.lock_clinic_actor(p_actor_id, null, true);

  if v_is_direct then
    if v_email is null or length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      or p_full_name is null or length(btrim(p_full_name)) not between 2 and 120 then
      raise sqlstate 'PT400' using message = 'Enter a valid staff name and email.';
    end if;
    select * into v_row from public.access_requests
    where clinic_id = '00000000-0000-0000-0000-000000000001' and lower(email) = v_email
      and status = 'pending' for update;
  else
    select * into v_row from public.access_requests
    where clinic_id = '00000000-0000-0000-0000-000000000001' and id = p_request_id for update;
    if not found then raise sqlstate 'PT404' using message = 'Access request not found.'; end if;
    if v_row.status = 'rejected' then
      raise sqlstate 'PT409' using message = 'Request has already been rejected.';
    end if;
    v_email := lower(btrim(v_row.email));
  end if;
  if v_email = 'cloud.dentallife@gmail.com' then
    raise sqlstate 'PT400' using message = 'The owner email cannot be provisioned as staff.';
  end if;

  v_user := internal.staff_auth_id(v_email);
  select m.status into v_status from public.clinic_members m
    where m.clinic_id = '00000000-0000-0000-0000-000000000001' and m.user_id = v_user;
  select u.banned_until > clock_timestamp() into v_auth_banned from auth.users u where u.id = v_user;
  if v_status = 'deactivated' or v_auth_banned then
    raise sqlstate 'PT409' using message = 'The existing account is deactivated or banned. Review its status first.';
  end if;

  select * into v_claim from internal.staff_provisioning where email = v_email for update;
  if v_is_direct and v_status = 'active' then
    if v_claim.direct and v_claim.completed_user_id = v_user then
      return jsonb_build_object('user_id', v_user, 'invited', v_claim.invited, 'complete', true);
    end if;
    raise sqlstate 'PT409' using message = 'A user with this email already exists.';
  end if;
  if v_row.status = 'approved' then
    if v_status is distinct from 'active' or
        (v_row.approved_user_id is not null and v_row.approved_user_id is distinct from v_user) then
      raise sqlstate 'PT409' using message = 'The approved request has no matching active membership.';
    end if;
    return jsonb_build_object('user_id', v_user, 'complete', true,
      'invited', coalesce(v_claim.completed_user_id = v_user and v_claim.invited, false));
  end if;

  if v_claim.id is null or v_claim.completed_user_id is not null
      or v_claim.request_id is distinct from v_row.id then
    delete from internal.staff_provisioning where email = v_email;
    insert into internal.staff_provisioning (email, request_id, full_name, designation, direct)
    values (v_email, v_row.id, case when v_is_direct then btrim(p_full_name) else v_row.full_name end,
      nullif(left(btrim(case when v_is_direct then p_designation else v_row.designation end), 100), ''),
      v_is_direct)
    returning * into v_claim;
    perform internal.log_audit_event(p_actor_id, v_actor, 'staff_provisioning_reserved',
      'staff_provisioning', v_claim.id::text, jsonb_build_object('request_id', v_row.id));
  end if;

  if v_user is null and (v_claim.invite_lease_until is null or v_claim.invite_lease_until <= clock_timestamp()) then
    update internal.staff_provisioning set invite_lease_until = clock_timestamp() + interval '60 seconds'
      where id = v_claim.id;
    v_send_invite := true;
  end if;
  return jsonb_build_object('claim_id', v_claim.id, 'email', v_email,
    'full_name', v_claim.full_name, 'user_id', v_user, 'complete', false, 'send_invite', v_send_invite);
end;
$$;

create function public.admin_finish_staff(
  p_actor_id uuid, p_claim_id uuid, p_user_id uuid
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_claim internal.staff_provisioning%rowtype;
  v_row public.access_requests%rowtype;
  v_auth auth.users%rowtype;
  v_actor text;
  v_status text;
  v_invited boolean;
begin
  perform internal.lock_administrative_clinic();
  select * into v_claim from internal.staff_provisioning where id = p_claim_id for update;
  if not found then raise sqlstate 'PT409' using message = 'This provisioning reservation is no longer current.'; end if;

  select * into v_row from public.access_requests
  where clinic_id = '00000000-0000-0000-0000-000000000001'
    and (id = v_claim.request_id or (v_claim.request_id is null and lower(email) = v_claim.email and status = 'pending'))
  for update;
  if v_claim.request_id is not null and (v_row.id is null or v_row.status = 'rejected') then
    raise sqlstate 'PT409' using message = 'This access request can no longer be approved.';
  end if;

  p_user_id := coalesce(p_user_id, internal.staff_auth_id(v_claim.email));
  v_actor := internal.lock_clinic_actor(p_actor_id, p_user_id, true);
  if p_user_id is null then
    raise sqlstate 'PT409' using message = 'No usable Auth identity exists yet. Retry provisioning.';
  end if;
  select * into v_auth from auth.users where id = p_user_id and deleted_at is null for update;
  if not found or lower(v_auth.email) is distinct from v_claim.email
      or internal.staff_auth_id(v_claim.email) is distinct from p_user_id then
    raise sqlstate 'PT409' using message = 'The Auth identity no longer matches the reservation.';
  end if;
  select status into v_status from public.clinic_members
  where clinic_id = '00000000-0000-0000-0000-000000000001' and user_id = p_user_id;
  if v_status = 'deactivated' or v_auth.banned_until > clock_timestamp() then
    raise sqlstate 'PT409' using message = 'The existing account is deactivated or banned. Review its status first.';
  end if;

  if v_claim.completed_user_id is not null then
    if v_claim.completed_user_id = p_user_id and v_status = 'active' then
      return jsonb_build_object('user_id', p_user_id, 'invited', v_claim.invited);
    end if;
    raise sqlstate 'PT409' using message = 'This provisioning reservation has already completed.';
  end if;
  if v_row.status = 'approved' then
    raise sqlstate 'PT409' using message = 'This access request has already been approved.';
  end if;

  v_invited := coalesce(v_auth.invited_at >= v_claim.created_at, false);
  if v_status is null then
    insert into public.users (id, full_name, designation)
    values (p_user_id, v_claim.full_name, v_claim.designation)
    on conflict (id) do update set full_name = excluded.full_name,
      designation = coalesce(excluded.designation, public.users.designation);

    insert into public.clinic_members (clinic_id, user_id, role, status)
    values ('00000000-0000-0000-0000-000000000001', p_user_id, 'staff', 'active');
    perform internal.log_audit_event(p_actor_id, v_actor, 'staff_provisioned',
      'clinic_members', p_user_id::text, jsonb_build_object('invited', v_invited, 'request_id', v_row.id));
  end if;

  if v_row.id is not null then
    update public.access_requests set status = 'approved', reviewed_at = clock_timestamp(),
      reviewed_by = p_actor_id, approved_user_id = p_user_id, rejection_reason = null where id = v_row.id;
    perform internal.log_audit_event(p_actor_id, v_actor, 'access_request_approved',
      'access_requests', v_row.id::text, jsonb_build_object('member_id', p_user_id));
  end if;
  update internal.staff_provisioning set completed_user_id = p_user_id, invited = v_invited, invite_lease_until = null
    where id = v_claim.id;
  return jsonb_build_object('user_id', p_user_id, 'invited', v_invited);
end;
$$;

create function public.admin_reject_access_request(
  p_actor_id uuid, p_request_id uuid, p_reason text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor text;
  v_row public.access_requests%rowtype;
  v_claim_id uuid;
begin
  perform internal.lock_administrative_clinic();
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

create function public.complete_account_setup_tx(
  p_actor_id uuid, p_full_name text, p_phone text, p_designation text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
  v_profile public.users%rowtype;
  v_email text;
begin
  perform internal.assert_service_role();
  v_role := internal.lock_clinic_actor(p_actor_id, null, false);
  if p_full_name is null or length(btrim(p_full_name)) not between 2 and 120 then
    raise sqlstate 'PT400' using message = 'Enter your full name (2 to 120 characters).';
  end if;
  update public.users set full_name = btrim(p_full_name),
    phone = nullif(left(btrim(p_phone), 30), ''),
    designation = nullif(left(btrim(p_designation), 100), ''),
    last_login_at = clock_timestamp()
  where id = p_actor_id returning * into v_profile;
  if not found then raise sqlstate 'PT404' using message = 'Clinic profile not found.'; end if;
  select email into v_email from auth.users where id = p_actor_id;
  return jsonb_build_object('completed', true, 'role', v_role, 'profile', jsonb_build_object(
    'id', v_profile.id, 'full_name', v_profile.full_name, 'phone', v_profile.phone,
    'designation', v_profile.designation, 'avatar_url', v_profile.avatar_url,
    'created_at', v_profile.created_at, 'last_login_at', v_profile.last_login_at,
    'email', v_email, 'role', v_role, 'status', 'active'));
end;
$$;

revoke all on function internal.lock_administrative_clinic(), internal.lock_clinic_actor(uuid, uuid, boolean),
  internal.staff_auth_id(text) from public, anon, authenticated, service_role;

revoke all on function public.admin_change_staff(uuid, uuid, text),
  public.admin_prepare_staff(uuid, uuid, text, text, text),
  public.admin_finish_staff(uuid, uuid, uuid),
  public.admin_reject_access_request(uuid, uuid, text),
  public.complete_account_setup_tx(uuid, text, text, text) from public, anon, authenticated;

grant execute on function public.admin_change_staff(uuid, uuid, text),
  public.admin_prepare_staff(uuid, uuid, text, text, text),
  public.admin_finish_staff(uuid, uuid, uuid),
  public.admin_reject_access_request(uuid, uuid, text),
  public.complete_account_setup_tx(uuid, text, text, text) to service_role;

drop function public.provision_staff_tx(uuid, text, text, uuid);
drop function public.set_staff_status_tx(uuid, text, uuid);
drop function public.set_staff_role_tx(uuid, text, uuid);
