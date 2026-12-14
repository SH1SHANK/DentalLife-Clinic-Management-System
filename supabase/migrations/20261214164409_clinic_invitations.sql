-- Invitation-first onboarding (Pass II WS1/WS2, authentication overhaul).
--
-- Separates four concepts that were previously conflated:
--   Auth identity (auth.users) | invitation (this table) |
--   access request (public.access_requests) | clinic membership (public.staff)
--
-- Membership is provisioned ONLY at invitation acceptance, atomically with
-- consumption of the single-use, email-bound, expiring token. Approval of
-- an access request now issues an invitation instead of provisioning a
-- staff row. Super Admin is deliberately NOT an invitable role: it remains
-- assignable only through change_staff (separate privileged operation).
--
-- Delivery is administrator-managed manual sharing; the schema stores no
-- delivery attempts/status (Pass II removal of provider email delivery).
--
-- Prepared and verified on an isolated local stack (pgTAP
-- 20_pass2_invitations.sql). NOT applied to the primary database in this
-- pass; ships in the release window (RELEASE_PROCEDURE step 4) together
-- with the clinic-invitations Edge Function and frontend.
--
-- Supersedes for submit_access_request: the 3-arg overload created earlier
-- is dropped and replaced by the 4-arg message-aware version, callable
-- ONLY by service_role (the PR-14 direction). The earlier prepared PR-14
-- migration (20261214161912) remains valid before this one: revoking
-- EXECUTE on the 3-arg signature is harmless once it is dropped here.

alter table public.access_requests
  add column if not exists message text
    check (message is null or char_length(message) <= 500);

-- ---------------------------------------------------------------------------
-- submit_access_request v2: no password (credentials are created during
-- onboarding), optional message, service_role only. Quota logic preserved
-- verbatim from the previous version (advisory lock + 5-minute window cap
-- + privacy-preserving short-circuits).
-- ---------------------------------------------------------------------------
drop function if exists public.submit_access_request(text, text, text);

create function public.submit_access_request(
  p_full_name text,
  p_email text,
  p_designation text default null,
  p_message text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_email text;
  v_designation text;
  v_message text;
  v_recent_count integer;
  v_confirmation constant text :=
    'Your access request has been submitted. The clinic administrator will review your request.';
begin
  if char_length(coalesce(p_full_name, '')) > 1000
     or char_length(coalesce(p_email, '')) > 254
     or char_length(coalesce(p_designation, '')) > 1000
     or char_length(coalesce(p_message, '')) > 2000 then
    return jsonb_build_object('outcome', 'validation', 'message', 'Check the details and try again.');
  end if;

  v_name := btrim(coalesce(p_full_name, ''));
  v_email := lower(btrim(coalesce(p_email, '')));
  v_designation := nullif(left(btrim(coalesce(p_designation, '')), 100), '');
  v_message := nullif(left(btrim(coalesce(p_message, '')), 500), '');

  if char_length(v_name) < 2 or char_length(v_name) > 120 or v_name ~ '[[:cntrl:]]' then
    return jsonb_build_object('outcome', 'validation', 'message', 'Enter your full name (2 to 120 characters).');
  end if;
  if char_length(v_email) < 3 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return jsonb_build_object('outcome', 'validation', 'message', 'Enter a valid email address.');
  end if;
  if v_message is not null and regexp_replace(v_message, '[[:space:]]', '', 'g') ~ '[[:cntrl:]]' then
    return jsonb_build_object('outcome', 'validation', 'message', 'Check the message and try again.');
  end if;

  perform pg_advisory_xact_lock(hashtext('dentallife:submit_access_request'));

  select count(*)::int into v_recent_count
  from public.access_requests ar
  where ar.requested_at >= now() - interval '5 minutes';

  if v_recent_count >= 20 then
    return jsonb_build_object('outcome', 'rate_limited', 'message', 'Too many access requests right now. Please try again later.');
  end if;

  if exists (select 1 from public.staff cm where lower(cm.email) = v_email)
     or exists (select 1 from public.access_requests ar2
                where ar2.email = v_email
                  and (ar2.status = 'pending' or ar2.requested_at >= now() - interval '15 minutes')) then
    return jsonb_build_object('outcome', 'ok', 'submitted', true, 'message', v_confirmation);
  end if;

  begin
    insert into public.access_requests (full_name, email, designation, message, status)
    values (v_name, v_email, v_designation, v_message, 'pending');
  exception when unique_violation then
    null;
  end;

  return jsonb_build_object('outcome', 'ok', 'submitted', true, 'message', v_confirmation);
end;
$$;

revoke all on function public.submit_access_request(text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_access_request(text, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- clinic_invitations
-- ---------------------------------------------------------------------------
create table public.clinic_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null
    check (email = lower(btrim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and char_length(email) <= 254),
  recipient_name text not null check (char_length(btrim(recipient_name)) between 2 and 120),
  designation text check (designation is null or char_length(btrim(designation)) <= 100),
  role text not null check (role in ('staff', 'admin')),
  message text check (message is null or char_length(message) <= 500),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid not null references public.staff(id) on delete restrict,
  access_request_id uuid references public.access_requests(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at > created_at),
  accepted_at timestamptz,
  accepted_user_id uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  check (accepted_at is null or accepted_user_id is not null),
  check (accepted_at is null or revoked_at is null)
);

-- At most one outstanding (neither accepted nor revoked) invitation per email.
create unique index clinic_invitations_outstanding_email_idx
  on public.clinic_invitations (email)
  where accepted_at is null and revoked_at is null;

create index clinic_invitations_created_by_idx on public.clinic_invitations (created_by);
create index clinic_invitations_expires_idx on public.clinic_invitations (expires_at);

alter table public.clinic_invitations enable row level security;

revoke all on public.clinic_invitations from public, anon, authenticated;
grant select on public.clinic_invitations to authenticated;

create policy clinic_invitations_admin_read on public.clinic_invitations
  for select to authenticated
  using ((select internal.staff_role()) in ('admin', 'super_admin'));

comment on table public.clinic_invitations is
  'Email-bound, single-use onboarding invitations. Only token hashes are stored; plaintext exists only in the creation response. Status is derived: accepted_at / revoked_at / expires_at vs now().';

-- ---------------------------------------------------------------------------
-- Internal helper: revoke outstanding invitations for an email, then mint one.
-- Caller must have already performed authorization.
-- ---------------------------------------------------------------------------
create function internal.create_invitation_row(
  p_email text,
  p_recipient_name text,
  p_designation text,
  p_role text,
  p_message text,
  p_expires_hours integer,
  p_created_by uuid,
  p_access_request_id uuid
) returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_hash text;
  v_id uuid;
  v_expires timestamptz := now() + make_interval(hours => greatest(1, least(coalesce(p_expires_hours, 72), 168)));
begin
  -- Serialize concurrent creates for the same email so revoke+insert is
  -- atomic per recipient (the partial unique index is the backstop).
  perform pg_advisory_xact_lock(hashtext('clinic_invitation:' || p_email));
  -- Only the SHA-256 hash is stored; the plaintext leaves exactly once,
  -- in the calling RPC's return value.
  v_hash := encode(sha256(convert_to(v_token, 'UTF8')), 'hex');

  update public.clinic_invitations
  set revoked_at = now()
  where email = p_email and accepted_at is null and revoked_at is null;

  insert into public.clinic_invitations
    (email, recipient_name, designation, role, message, token_hash, created_by, access_request_id, expires_at)
  values
    (p_email, btrim(p_recipient_name), nullif(btrim(coalesce(p_designation, '')), ''), p_role,
     nullif(btrim(coalesce(p_message, '')), ''), v_hash, p_created_by, p_access_request_id, v_expires)
  returning id into v_id;

  return query select v_id, v_token, v_expires;
end;
$$;

revoke all on function internal.create_invitation_row(text, text, text, text, text, integer, uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- create_clinic_invitation (admin / super_admin; admin role needs super_admin)
-- ---------------------------------------------------------------------------
create function public.create_clinic_invitation(
  p_email text,
  p_recipient_name text,
  p_designation text default null,
  p_role text default 'staff',
  p_message text default null,
  p_expires_hours integer default 72,
  p_access_request_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor text := internal.lock_staff_admin(auth.uid());
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_result record;
begin
  if p_role not in ('staff', 'admin') then
    raise sqlstate 'PT400' using message = 'Choose the Staff or Administrator role.';
  end if;
  if p_role = 'admin' and v_actor <> 'super_admin' then
    raise insufficient_privilege using message = 'Only a Super Admin can invite administrators.';
  end if;
  if char_length(v_email) < 3 or char_length(v_email) > 254
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or char_length(btrim(coalesce(p_recipient_name, ''))) not between 2 and 120 then
    raise sqlstate 'PT400' using message = 'Check the recipient name and email.';
  end if;
  if exists (select 1 from public.staff where lower(email) = v_email) then
    raise sqlstate 'PT409' using message = 'This email already belongs to a clinic member.';
  end if;
  if auth.uid() = (select id from public.staff where lower(email) = v_email) then
    raise insufficient_privilege using message = 'You cannot invite yourself.';
  end if;
  if p_access_request_id is not null then
    -- Lock the linked request so a concurrent reject cannot interleave
    -- with invitation issuance or later acceptance.
    perform 1 from public.access_requests where id = p_access_request_id for update;
    if not found then
      raise sqlstate 'PT404' using message = 'Access request not found.';
    end if;
    if (select lower(email) from public.access_requests where id = p_access_request_id) <> v_email then
      raise sqlstate 'PT400' using message = 'The invitation email does not match the access request.';
    end if;
    if (select status from public.access_requests where id = p_access_request_id) = 'rejected' then
      raise sqlstate 'PT409' using message = 'This access request was declined.';
    end if;
  end if;

  select * into v_result from internal.create_invitation_row(
    v_email, p_recipient_name, p_designation, p_role, p_message, p_expires_hours, auth.uid(), p_access_request_id);

  perform internal.log_audit_event(auth.uid(), v_actor, 'invitation_created', 'clinic_invitations', v_result.invitation_id::text,
    jsonb_build_object('role', p_role, 'access_request_id', p_access_request_id));

  return jsonb_build_object(
    'id', v_result.invitation_id,
    'token', v_result.token,
    'expires_at', v_result.expires_at,
    'email', v_email,
    'role', p_role);
end;
$$;

-- ---------------------------------------------------------------------------
-- regenerate_clinic_invitation: rotate token on the same row.
-- ---------------------------------------------------------------------------
create function public.regenerate_clinic_invitation(p_invitation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor text := internal.lock_staff_admin(auth.uid());
  v_row public.clinic_invitations%rowtype;
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_expires timestamptz;
begin
  select * into v_row from public.clinic_invitations where id = p_invitation_id for update;
  if not found then raise sqlstate 'PT404' using message = 'Invitation not found.'; end if;
  if v_row.role = 'admin' and v_actor <> 'super_admin' then
    raise insufficient_privilege using message = 'Only a Super Admin can manage administrator invitations.';
  end if;
  if v_row.accepted_at is not null then
    raise sqlstate 'PT409' using message = 'This invitation has already been accepted.';
  end if;
  if exists (select 1 from public.staff where lower(email) = v_row.email) then
    raise sqlstate 'PT409' using message = 'This email already belongs to a clinic member.';
  end if;
  -- Preserve the original validity window (backend and UI agree: a
  -- regenerated link lives for exactly as long as the original would have).
  v_expires := now() + (v_row.expires_at - v_row.created_at);
  -- Supersede any other outstanding invitation for this email so reviving
  -- this row can never violate the one-outstanding unique index.
  update public.clinic_invitations
  set revoked_at = now()
  where email = v_row.email and id <> v_row.id and accepted_at is null and revoked_at is null;

  update public.clinic_invitations
  set token_hash = encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
      revoked_at = null,
      expires_at = v_expires
  where id = v_row.id;

  perform internal.log_audit_event(auth.uid(), v_actor, 'invitation_regenerated', 'clinic_invitations', v_row.id::text,
    jsonb_build_object('role', v_row.role));

  return jsonb_build_object('id', v_row.id, 'token', v_token, 'expires_at', v_expires, 'email', v_row.email, 'role', v_row.role);
end;
$$;

-- ---------------------------------------------------------------------------
-- revoke_clinic_invitation
-- ---------------------------------------------------------------------------
create function public.revoke_clinic_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor text := internal.lock_staff_admin(auth.uid());
  v_row public.clinic_invitations%rowtype;
begin
  select * into v_row from public.clinic_invitations where id = p_invitation_id for update;
  if not found then raise sqlstate 'PT404' using message = 'Invitation not found.'; end if;
  if v_row.role = 'admin' and v_actor <> 'super_admin' then
    raise insufficient_privilege using message = 'Only a Super Admin can manage administrator invitations.';
  end if;
  if v_row.accepted_at is not null then
    raise sqlstate 'PT409' using message = 'This invitation has already been accepted.';
  end if;
  update public.clinic_invitations set revoked_at = now() where id = v_row.id and revoked_at is null;
  perform internal.log_audit_event(auth.uid(), v_actor, 'invitation_revoked', 'clinic_invitations', v_row.id::text,
    jsonb_build_object('role', v_row.role));
end;
$$;

-- ---------------------------------------------------------------------------
-- validate_invitation: safe preview for the landing page. Bearer-token
-- addressed; returns no token, no staff data, minimal identity context.
-- ---------------------------------------------------------------------------
create function public.validate_invitation(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_row public.clinic_invitations%rowtype;
  v_clinic text;
  v_inviter text;
  v_reason text;
begin
  if p_token is null or char_length(p_token) <> 64 or p_token !~ '^[0-9a-f]+$' then
    return jsonb_build_object('valid', false, 'reason', 'invalid');
  end if;
  v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  select * into v_row from public.clinic_invitations where token_hash = v_hash;
  if not found then
    return jsonb_build_object('valid', false, 'reason', 'invalid');
  end if;

  v_reason := case
    when v_row.accepted_at is not null then 'accepted'
    when v_row.revoked_at is not null then 'revoked'
    when v_row.expires_at <= now() then 'expired'
    else 'ok' end;

  select clinic_name into v_clinic from public.clinic_settings where id;
  select split_part(btrim(full_name), ' ', 1) into v_inviter from public.staff where id = v_row.created_by;

  -- Non-ok states disclose nothing beyond the reason + expiry: holders of
  -- expired/revoked/consumed links learn no recipient or inviter details.
  if v_reason <> 'ok' then
    return jsonb_build_object('valid', false, 'reason', v_reason, 'expires_at', v_row.expires_at);
  end if;

  return jsonb_build_object(
    'valid', true,
    'reason', v_reason,
    'recipient_name', v_row.recipient_name,
    'role', v_row.role,
    'expires_at', v_row.expires_at,
    'clinic_name', coalesce(v_clinic, 'DentalLife'),
    'inviter_name', v_inviter,
    'message', v_row.message);
end;
$$;

-- ---------------------------------------------------------------------------
-- accept_clinic_invitation: atomic consume + membership activation.
-- Caller must be authenticated with a verified email matching the invitation.
-- ---------------------------------------------------------------------------
create function public.accept_clinic_invitation(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_hash text;
  v_row public.clinic_invitations%rowtype;
  v_user record;
  v_member public.staff%rowtype;
  v_req_status text;
begin
  if v_uid is null then
    raise insufficient_privilege using message = 'Sign in or create your account first.';
  end if;
  if p_token is null or char_length(p_token) <> 64 or p_token !~ '^[0-9a-f]+$' then
    raise sqlstate 'PT404' using message = 'This invitation link is invalid.';
  end if;
  v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');

  select id, email, email_confirmed_at, deleted_at, banned_until into v_user
  from auth.users where id = v_uid for share;
  if not found or v_user.deleted_at is not null
     or (v_user.banned_until is not null and v_user.banned_until > now()) then
    raise insufficient_privilege using message = 'This account cannot accept invitations.';
  end if;
  if v_user.email_confirmed_at is null then
    raise sqlstate 'PT409' using message = 'Verify your email address before accepting this invitation.';
  end if;

  select * into v_row from public.clinic_invitations where token_hash = v_hash for update;
  if not found then
    raise sqlstate 'PT404' using message = 'This invitation link is invalid.';
  end if;
  if v_row.accepted_at is not null then
    raise sqlstate 'PT409' using message = 'This invitation has already been used.';
  end if;
  if v_row.revoked_at is not null then
    raise sqlstate 'PT409' using message = 'This invitation has been revoked. Ask your administrator for a new link.';
  end if;
  if v_row.expires_at <= now() then
    raise sqlstate 'PT409' using message = 'This invitation has expired. Ask your administrator for a new link.';
  end if;
  if lower(btrim(v_user.email)) <> v_row.email then
    raise insufficient_privilege using message = 'Use the email address this invitation was sent to.';
  end if;
  if v_row.access_request_id is not null then
    -- Lock the linked request first: a concurrent rejection either commits
    -- before this lock (seen below) or waits until acceptance completes.
    select status into v_req_status from public.access_requests
    where id = v_row.access_request_id for update;
    if not found or v_req_status = 'rejected' then
      raise sqlstate 'PT409' using message = 'This invitation is no longer valid.';
    end if;
  end if;

  select * into v_member from public.staff where id = v_uid for update;
  if found then
    if v_member.status = 'deactivated' then
      raise sqlstate 'PT409' using message = 'Your clinic membership is deactivated. Contact your administrator.';
    end if;
    raise sqlstate 'PT409' using message = 'You are already a clinic member. Sign in instead.';
  end if;
  if exists (select 1 from public.staff where lower(email) = v_row.email) then
    raise sqlstate 'PT409' using message = 'This email already belongs to a clinic member.';
  end if;

  insert into public.staff (id, email, full_name, designation, role, status, joined_at, last_login_at)
  values (v_uid, v_row.email, v_row.recipient_name, v_row.designation, v_row.role, 'active', now(), now());

  update public.clinic_invitations
  set accepted_at = now(), accepted_user_id = v_uid
  where id = v_row.id;

  if v_row.access_request_id is not null then
    update public.access_requests
    set status = 'approved', approved_user_id = v_uid
    where id = v_row.access_request_id and status <> 'rejected';
  end if;

  perform internal.log_audit_event(v_uid, v_row.role, 'invitation_accepted', 'staff', v_uid::text,
    jsonb_build_object('invitation_id', v_row.id, 'role', v_row.role, 'access_request_id', v_row.access_request_id));
  perform internal.log_audit_event(v_uid, v_row.role, 'staff_provisioned', 'staff', v_uid::text,
    jsonb_build_object('via', 'invitation', 'invitation_id', v_row.id));

  return jsonb_build_object('staff_id', v_uid, 'role', v_row.role, 'email', v_row.email);
end;
$$;

-- ---------------------------------------------------------------------------
-- approve_access_request_with_invitation: approval issues an invitation
-- (no membership yet). Also serves as the recovery path for requests
-- approved under the old flow that never completed onboarding.
-- ---------------------------------------------------------------------------
create function public.approve_access_request_with_invitation(
  p_request_id uuid,
  p_role text default 'staff',
  p_message text default null,
  p_expires_hours integer default 72
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor text := internal.lock_staff_admin(auth.uid());
  v_req public.access_requests%rowtype;
  v_result record;
begin
  if p_role not in ('staff', 'admin') then
    raise sqlstate 'PT400' using message = 'Choose the Staff or Administrator role.';
  end if;
  if p_role = 'admin' and v_actor <> 'super_admin' then
    raise insufficient_privilege using message = 'Only a Super Admin can approve administrator access.';
  end if;

  select * into v_req from public.access_requests where id = p_request_id for update;
  if not found or v_req.status = 'rejected' then
    raise sqlstate 'PT409' using message = 'Request unavailable. Refresh the team list.';
  end if;
  if exists (select 1 from public.clinic_invitations where access_request_id = v_req.id and accepted_at is not null) then
    raise sqlstate 'PT409' using message = 'This applicant has already completed onboarding.';
  end if;
  if exists (select 1 from public.staff where lower(email) = lower(v_req.email)) then
    raise sqlstate 'PT409' using message = 'This email already belongs to a clinic member.';
  end if;

  select * into v_result from internal.create_invitation_row(
    lower(btrim(v_req.email)), v_req.full_name, v_req.designation, p_role, p_message,
    p_expires_hours, auth.uid(), v_req.id);

  update public.access_requests
  set status = 'approved', reviewed_at = now(), reviewed_by = auth.uid(), rejection_reason = null
  where id = v_req.id;

  perform internal.log_audit_event(auth.uid(), v_actor, 'access_request_approved', 'access_requests', v_req.id::text,
    jsonb_build_object('role', p_role, 'invitation_id', v_result.invitation_id));
  perform internal.log_audit_event(auth.uid(), v_actor, 'invitation_created', 'clinic_invitations', v_result.invitation_id::text,
    jsonb_build_object('role', p_role, 'access_request_id', v_req.id));

  return jsonb_build_object(
    'id', v_result.invitation_id,
    'token', v_result.token,
    'expires_at', v_result.expires_at,
    'email', lower(btrim(v_req.email)),
    'role', p_role);
end;
$$;

-- ---------------------------------------------------------------------------
-- list_admin_activity: sanitized administrative audit feed (admin+).
-- Clinical payloads and metadata are deliberately excluded.
-- ---------------------------------------------------------------------------
create function public.list_admin_activity(p_limit integer default 50)
returns table (
  occurred_at timestamptz,
  action text,
  entity_type text,
  entity_id text,
  actor_name text,
  actor_role text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor text := internal.lock_staff_admin(auth.uid());
begin
  return query
  select a.occurred_at, a.action, a.entity_type, a.entity_id,
         s.full_name, a.actor_role
  from internal.audit_logs a
  left join public.staff s on s.id = a.actor_id
  order by a.occurred_at desc
  limit greatest(1, least(coalesce(p_limit, 50), 200));
end;
$$;

-- Grants ----------------------------------------------------------------------
revoke all on function public.create_clinic_invitation(text, text, text, text, text, integer, uuid) from public, anon;
grant execute on function public.create_clinic_invitation(text, text, text, text, text, integer, uuid) to authenticated;

revoke all on function public.regenerate_clinic_invitation(uuid) from public, anon;
grant execute on function public.regenerate_clinic_invitation(uuid) to authenticated;

revoke all on function public.revoke_clinic_invitation(uuid) from public, anon;
grant execute on function public.revoke_clinic_invitation(uuid) to authenticated;

revoke all on function public.validate_invitation(text) from public;
grant execute on function public.validate_invitation(text) to anon, authenticated;

revoke all on function public.accept_clinic_invitation(text) from public, anon;
grant execute on function public.accept_clinic_invitation(text) to authenticated;

revoke all on function public.approve_access_request_with_invitation(uuid, text, text, integer) from public, anon;
grant execute on function public.approve_access_request_with_invitation(uuid, text, text, integer) to authenticated;

revoke all on function public.list_admin_activity(integer) from public, anon;
grant execute on function public.list_admin_activity(integer) to authenticated;
