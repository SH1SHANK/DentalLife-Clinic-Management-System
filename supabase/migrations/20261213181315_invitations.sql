-- Booking and cancellation commit independently of Google. Only the service
-- role may reserve an event or record Google's response (the existing staff
-- grants are limited to the appointment fields).
alter table public.appointments add column invitation_started_at timestamptz;

drop trigger appointment_changed on public.appointments;
create or replace function internal.invalidate_invitation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  has_email boolean;
  connection_status text;
begin
  if tg_table_name = 'patients' then
    -- A changed recipient also invalidates any in-flight version. Updating a
    -- patient never sends email; staff can explicitly request the new invite.
    update public.appointments set
      invitation_status = case when google_event_id is null then 'not_sent' else 'failed' end,
      invitation_error = case when google_event_id is not null then 'Patient email changed. Update the invitation.' end,
      invitation_sent_at = null
    where patient_id = new.id and status = 'scheduled';
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if (new.patient_id, new.start_at, new.end_at, new.status) is not distinct from
       (old.patient_id, old.start_at, old.end_at, old.status) then return new; end if;
    if new.status = 'scheduled' and old.invitation_status = 'cancelled' then
      -- A confirmed cancellation leaves a Google tombstone, not a reusable ID.
      new.google_event_id := null;
      new.invitation_account := null;
    end if;
  end if;
  if new.status not in ('scheduled', 'cancelled') then
    if new.invitation_status = 'pending' then
      new.invitation_status := 'failed';
      new.invitation_error := 'Appointment closed before Google confirmed the request.';
    end if;
    return new;
  end if;

  new.invitation_sent_at := null;
  new.invitation_error := null;
  new.invitation_status := 'not_sent';
  if new.google_event_id is null then
    if new.status = 'cancelled' then return new; end if;
    select btrim(p.email) ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' into has_email
    from public.patients p where p.id = new.patient_id;
    if has_email is not true then return new; end if;
  end if;
  select status into connection_status from internal.google_calendar_connections where id = 1;
  if connection_status = 'connected' then
    new.invitation_status := 'pending';
  else
    if new.google_event_id is not null or connection_status = 'expired' then
      new.invitation_status := 'failed';
    end if;
    new.invitation_error := 'Ask an administrator to connect Google Calendar.';
  end if;
  return new;
end $$;

create trigger appointment_changed before insert or update of patient_id, start_at, end_at, status
on public.appointments for each row execute function internal.invalidate_invitation();

-- Replace the general credential reader with a service-only reservation for
-- one current appointment. Retain the ID across timeouts and failed writes.
drop function public.get_google_calendar_connection(boolean);
create function public.begin_google_invitation(p_appointment_id uuid, p_updated_at timestamptz, p_account text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  appt public.appointments;
  connection internal.google_calendar_connections;
  recipient text;
  had_event boolean;
  problem text;
begin
  perform internal.assert_service_role();
  select * into appt from public.appointments
    where id = p_appointment_id and updated_at = p_updated_at for update;
  if not found or appt.status not in ('scheduled', 'cancelled') then
    return jsonb_build_object('status', 'stale');
  end if;
  if appt.invitation_status in ('sent', 'cancelled') then
    return jsonb_build_object('status', appt.invitation_status);
  end if;
  -- Do not race an interrupted insert with a cancellation that sees a 404.
  -- A new booking/edit can still commit while the earlier request is running.
  if appt.invitation_started_at > clock_timestamp() - interval '1 minute' then
    return jsonb_build_object('status', 'busy');
  end if;
  had_event := appt.google_event_id is not null;
  if appt.status = 'scheduled' then
    select nullif(btrim(email), '') into recipient from public.patients where id = appt.patient_id;
  end if;
  if recipient is null and not had_event then
    return jsonb_build_object('status', 'not_sent');
  end if;
  select * into connection from internal.google_calendar_connections where id = 1;
  if connection.status is distinct from 'connected' then
    problem := 'Ask an administrator to connect Google Calendar.';
  elsif connection.account_email <> p_account or
        (appt.invitation_account is not null and appt.invitation_account <> connection.account_email) then
    problem := 'Reconnect the original Google Calendar account.';
  end if;
  if problem is not null then
    update public.appointments set invitation_status = 'failed', invitation_error = problem,
      invitation_started_at = null where id = appt.id;
    return jsonb_build_object('status', 'failed');
  end if;

  update public.appointments set
    google_event_id = coalesce(google_event_id, replace(gen_random_uuid()::text, '-', '')),
    invitation_account = connection.account_email,
    invitation_status = 'pending', invitation_error = null, invitation_started_at = clock_timestamp()
  where id = appt.id returning * into appt;
  return jsonb_build_object(
    'status', 'pending', 'updated_at', appt.updated_at, 'started_at', appt.invitation_started_at,
    'event_id', appt.google_event_id, 'had_event', had_event, 'cancelled', appt.status = 'cancelled',
    'start_at', appt.start_at, 'end_at', appt.end_at, 'email', recipient, 'sent_at', appt.invitation_sent_at,
    'encrypted_refresh_token', connection.encrypted_refresh_token, 'token_iv', connection.token_iv
  );
end $$;

-- A late refresh failure must not expire replacement credentials.
drop function public.mark_google_calendar_connection_expired(text);
create function public.mark_google_calendar_connection_expired(p_token_iv text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform internal.assert_service_role();
  update internal.google_calendar_connections set status = 'expired',
    last_error = 'Google authorization expired or was revoked.', updated_at = now()
  where id = 1 and token_iv = p_token_iv;
end $$;

-- There is only one OAuth operation. Keep the hashed, expiring state private,
-- consume it exactly once before code exchange, then recheck the original
-- administrator and expiry when committing the encrypted credential.
drop function public.create_google_calendar_oauth_state(text, uuid, text, timestamptz);
drop function public.consume_google_calendar_oauth_state(text, text);
drop function public.upsert_google_calendar_connection(text, text, text, uuid);
drop function public.disconnect_google_calendar(uuid);

alter table internal.google_calendar_oauth_states drop column operation,
  add column consumed boolean not null default false;

create function public.create_google_calendar_oauth_state(p_state_hash text, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform internal.assert_service_role();
  perform internal.lock_staff_admin(p_user_id);
  delete from internal.google_calendar_oauth_states where expires_at <= now() or user_id = p_user_id;
  insert into internal.google_calendar_oauth_states(state_hash, user_id, expires_at)
  values (p_state_hash, p_user_id, now() + interval '10 minutes');
end $$;

create function public.consume_google_calendar_oauth_state(p_state_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare actor uuid;
begin
  perform internal.assert_service_role();
  update internal.google_calendar_oauth_states set consumed = true
  where state_hash = p_state_hash and not consumed and expires_at > clock_timestamp()
  returning user_id into actor;
  if not found then return false; end if;
  perform internal.lock_staff_admin(actor);
  return true;
end $$;

create function public.upsert_google_calendar_connection(
  p_state_hash text, p_account_email text, p_encrypted_refresh_token text, p_token_iv text
) returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid; actor_role text;
begin
  perform internal.assert_service_role();
  delete from internal.google_calendar_oauth_states
  where state_hash = p_state_hash and consumed and expires_at > clock_timestamp()
  returning user_id into actor;
  if not found then raise insufficient_privilege; end if;
  actor_role := internal.lock_staff_admin(actor);
  insert into internal.google_calendar_connections(id, account_email, encrypted_refresh_token, token_iv)
  values (1, lower(p_account_email), p_encrypted_refresh_token, p_token_iv)
  on conflict (id) do update set account_email = excluded.account_email,
    encrypted_refresh_token = excluded.encrypted_refresh_token, token_iv = excluded.token_iv,
    status = 'connected', last_error = null, updated_at = now();
  perform internal.log_audit_event(actor, actor_role, 'google_calendar_connected', 'google_calendar_connections', '1');
end $$;

create function public.disconnect_google_calendar(p_actor_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor_role text; credential jsonb;
begin
  perform internal.assert_service_role();
  actor_role := internal.lock_staff_admin(p_actor_id);
  delete from internal.google_calendar_oauth_states;
  delete from internal.google_calendar_connections where id = 1
    returning jsonb_build_object('encrypted_refresh_token', encrypted_refresh_token, 'token_iv', token_iv)
    into credential;
  if found then
    update public.appointments set invitation_status = 'failed',
      invitation_error = 'Google Calendar disconnected. Reconnect and retry.'
    where invitation_status = 'pending';
    perform internal.log_audit_event(p_actor_id, actor_role, 'google_calendar_disconnected', 'google_calendar_connections', '1');
  end if;
  return credential;
end $$;

revoke all on function public.begin_google_invitation, public.mark_google_calendar_connection_expired,
  public.create_google_calendar_oauth_state, public.consume_google_calendar_oauth_state,
  public.upsert_google_calendar_connection, public.disconnect_google_calendar from public, anon, authenticated;
grant execute on function public.begin_google_invitation, public.mark_google_calendar_connection_expired,
  public.create_google_calendar_oauth_state, public.consume_google_calendar_oauth_state,
  public.upsert_google_calendar_connection, public.disconnect_google_calendar to service_role;
notify pgrst, 'reload schema';
