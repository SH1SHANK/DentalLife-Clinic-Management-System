-- Staff access is keyed only by Auth user ID. The service client reads staff;
-- role and status changes must go through the audited transactions below.
revoke all on public.staff, public.access_requests from service_role;
grant select on public.staff, public.access_requests to service_role;

alter table public.staff
  add column haptics_enabled boolean,
  add constraint staff_active_owner check (role <> 'super_admin' or status = 'active'),
  add constraint staff_phone_length check (length(phone) <= 30),
  add constraint staff_designation_length check (length(designation) <= 100),
  add constraint staff_avatar_owner check (
    avatar_url ~ ('^' || id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$')
  );
create unique index staff_single_owner on public.staff (role) where role = 'super_admin';
grant update (haptics_enabled) on public.staff to authenticated;

drop function public.get_team_directory();
drop function public.complete_my_account_setup(text, text, text);
drop function public.record_login_activity();

-- Keep the directory's last login and confirmed email in sync with Auth,
-- rather than accepting a last-login write from each open browser tab.
drop trigger staff_email_changed on auth.users;
drop function internal.update_staff_email();
create function internal.sync_staff_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.staff set email = lower(new.email), last_login_at = new.last_sign_in_at
  where id = new.id;
  return new;
end $$;
revoke all on function internal.sync_staff_identity() from public, anon, authenticated, service_role;
create trigger staff_identity_changed after update of email, last_sign_in_at on auth.users
  for each row when (new.email is distinct from old.email or new.last_sign_in_at is distinct from old.last_sign_in_at)
  execute function internal.sync_staff_identity();

create or replace function internal.staff_role() returns text
language sql stable security definer set search_path = '' as $$
  select s.role from public.staff s join auth.users u on u.id = s.id
  where s.id = auth.uid() and s.status = 'active' and u.email_confirmed_at is not null
    and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
$$;

-- One authorization snapshot: an inactive or not-yet-approved identity cannot
-- read the staff directory, Auth table or access request queue through RLS.
drop function public.current_staff_access();
create function public.current_staff_access()
returns table (role text, member_status text, full_name text, email text, phone text,
               designation text, avatar_url text, access_request_status text, haptics_enabled boolean)
language sql stable security definer set search_path = '' as $$
  select s.role,
    case when s.id is not null and internal.staff_role() is null then 'deactivated' else s.status end,
    s.full_name, lower(u.email), s.phone, s.designation, s.avatar_url,
    case when s.id is not null then 'approved'
         when u.email_confirmed_at is not null then coalesce((
           select r.status from public.access_requests r where lower(r.email) = lower(u.email)
           order by r.requested_at desc limit 1
         ), 'none') else 'none' end,
    s.haptics_enabled
  from auth.users u left join public.staff s on s.id = u.id
  where u.id = auth.uid() and u.deleted_at is null
$$;
revoke all on function public.current_staff_access() from public, anon, authenticated, service_role;
grant execute on function public.current_staff_access() to authenticated;

-- Hold the actor's permission through the write, including when an invitation
-- has just returned from Auth. No clinic-wide lock or JWT role claims.
create function internal.lock_staff_admin(p_actor uuid) returns text
language plpgsql set search_path = '' as $$
declare
  actor_role text;
begin
  select s.role into actor_role from public.staff s join auth.users u on u.id = s.id
  where s.id = p_actor and s.status = 'active' and s.role in ('admin', 'super_admin')
    and u.email_confirmed_at is not null and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now()) for share;
  if not found then raise insufficient_privilege; end if;
  return actor_role;
end $$;
revoke all on function internal.lock_staff_admin(uuid) from public, anon, authenticated, service_role;

create or replace function public.change_staff(p_target_id uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor text := internal.lock_staff_admin(auth.uid());
  target public.staff;
  account record;
  changed_at timestamptz := clock_timestamp();
  ban_length constant interval := interval '876000 hours';
  next_value text;
begin
  if p_target_id = auth.uid() then raise insufficient_privilege; end if;
  select u.banned_until, u.email_confirmed_at into account from auth.users u
    where u.id = p_target_id and u.deleted_at is null for update;
  if not found then raise insufficient_privilege; end if;
  select * into target from public.staff where id = p_target_id for update;
  if not found or target.role = 'super_admin' or (actor = 'admin' and target.role <> 'staff') then
    raise insufficient_privilege;
  end if;

  if p_action in ('deactivate', 'reactivate') then
    next_value := case when p_action = 'deactivate' then 'deactivated' else 'active' end;
    if next_value = target.status then return; end if;
    -- Match the existing DentalLife ban duration. Never clear a separate Auth ban.
    if p_action = 'deactivate' then
      update auth.users set banned_until = changed_at + ban_length where id = target.id
        and (banned_until is null or banned_until <= changed_at);
    elsif account.banned_until > changed_at then
      if account.banned_until is distinct from target.deactivated_at + ban_length then
        raise sqlstate 'PT409' using message = 'Resolve the separate Auth restriction before reactivating this account.';
      end if;
      update auth.users set banned_until = null where id = target.id;
    end if;
    update public.staff set status = next_value,
      deactivated_at = case when p_action = 'deactivate' then changed_at end,
      deactivated_by = case when p_action = 'deactivate' then auth.uid() end
    where id = target.id;
    perform internal.log_audit_event(auth.uid(), actor, 'staff_' || next_value, 'staff', target.id::text,
      jsonb_build_object('from', target.status, 'to', next_value));
  elsif actor = 'super_admin' and p_action in ('promote_to_admin', 'demote_to_staff') then
    next_value := case when p_action = 'promote_to_admin' then 'admin' else 'staff' end;
    if next_value = target.role then return; end if;
    if next_value = 'admin' and (target.status <> 'active' or account.email_confirmed_at is null
        or account.banned_until > changed_at) then
      raise sqlstate 'PT409' using message = 'Only active, verified staff can be promoted.';
    end if;
    update public.staff set role = next_value where id = target.id;
    perform internal.log_audit_event(auth.uid(), actor, 'staff_role_changed', 'staff', target.id::text,
      jsonb_build_object('from', target.role, 'to', next_value));
  else
    raise insufficient_privilege;
  end if;
end $$;

create or replace function public.reject_access_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor text := internal.lock_staff_admin(auth.uid());
begin
  update public.access_requests set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_request_id and status = 'pending';
  if not found then raise sqlstate 'PT409' using message = 'Request unavailable. Refresh the team list.'; end if;
  perform internal.log_audit_event(auth.uid(), actor, 'access_request_rejected', 'access_requests', p_request_id::text);
end $$;

-- Link a confirmed account directly. Otherwise ask the Edge Function to invite
-- (or re-invite) and call again with the exact Auth ID. An interrupted call
-- leaves either a retryable Auth invitation or a fully committed approval.
drop function public.authorize_staff(uuid, text, text, text, uuid);
create function public.authorize_staff(
  p_actor uuid, p_email text default null, p_name text default null, p_designation text default null,
  p_request uuid default null, p_invited_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor text;
  recipient text := lower(btrim(p_email));
  req public.access_requests;
  account record;
  member public.staff;
begin
  perform internal.assert_service_role();
  actor := internal.lock_staff_admin(p_actor);
  if p_request is not null then
    select * into req from public.access_requests where id = p_request for update;
    if not found or req.status = 'rejected' or (recipient is not null and recipient <> lower(req.email)) then
      raise sqlstate 'PT409' using message = 'Request unavailable. Refresh the team list.';
    end if;
    recipient := lower(req.email);
    p_name := req.full_name;
    p_designation := req.designation;
  else
    select * into req from public.access_requests where lower(email) = recipient and status = 'pending' for update;
  end if;
  if recipient is null or length(recipient) > 254 or recipient !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or p_name is null or length(btrim(p_name)) not between 2 and 120 or length(p_designation) > 100 then
    raise sqlstate 'PT400' using message = 'Check the staff name, email and designation.';
  end if;

  begin
    select id, email_confirmed_at, invited_at, banned_until, last_sign_in_at into strict account
    from auth.users where lower(email) = recipient and deleted_at is null for update;
  exception
    when no_data_found then
      if p_invited_id is not null or req.status = 'approved' then
        raise sqlstate 'PT409' using message = 'The Auth account changed. Review the directory.';
      end if;
      return jsonb_build_object('outcome', 'invite', 'email', recipient, 'request_id', req.id);
    when too_many_rows then
      raise sqlstate 'PT409' using message = 'Multiple Auth accounts match this email.';
  end;

  select * into member from public.staff where id = account.id for update;
  if account.id = p_actor or member.role in ('admin', 'super_admin') then raise insufficient_privilege; end if;
  if account.banned_until > now() or member.status = 'deactivated' then
    raise sqlstate 'PT409' using message = 'Account restricted. Review the directory before inviting.';
  end if;
  if req.status = 'approved' then
    if req.approved_user_id is distinct from member.id or member.id is null then
      raise sqlstate 'PT409' using message = 'The approved request no longer matches an active account.';
    end if;
    return jsonb_build_object('outcome', 'existing');
  end if;
  if (p_invited_id is not null and p_invited_id <> account.id)
     or (account.email_confirmed_at is null and account.invited_at is null) then
    raise sqlstate 'PT409' using message = 'Verify the existing Auth account before granting access.';
  end if;
  if account.email_confirmed_at is null and p_invited_id is null then
    return jsonb_build_object('outcome', 'invite', 'email', recipient, 'request_id', req.id);
  end if;

  if member.id is null then
    insert into public.staff (id, email, full_name, designation, role, last_login_at)
    values (account.id, recipient, btrim(p_name), nullif(btrim(p_designation), ''), 'staff', account.last_sign_in_at);
    perform internal.log_audit_event(p_actor, actor, 'staff_provisioned', 'staff', account.id::text,
      jsonb_build_object('request_id', req.id, 'invited', p_invited_id is not null));
  elsif p_invited_id is not null then
    perform internal.log_audit_event(p_actor, actor, 'staff_reinvited', 'staff', account.id::text);
  end if;
  if req.id is not null then
    update public.access_requests set status = 'approved', reviewed_at = now(), reviewed_by = p_actor,
      approved_user_id = account.id, rejection_reason = null where id = req.id;
    perform internal.log_audit_event(p_actor, actor, 'access_request_approved', 'access_requests', req.id::text,
      jsonb_build_object('staff_id', account.id));
  end if;
  return jsonb_build_object('outcome', case when p_invited_id is not null then 'invited'
    when member.id is null then 'authorized' else 'existing' end);
end $$;
revoke all on function public.authorize_staff(uuid, text, text, text, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.authorize_staff(uuid, text, text, text, uuid, uuid) to service_role;
notify pgrst, 'reload schema';
