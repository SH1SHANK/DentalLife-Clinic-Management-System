-- Phase 12.2 cutover: fixed Google Calendar connection.
-- The clinic Google refresh token now lives only in Edge secrets
-- (GOOGLE_REFRESH_TOKEN). The dynamic per-connection credential table,
-- OAuth state table and their RPCs are retired. Appointment invitation
-- reservation logic is unchanged except that it no longer consults any
-- connection table or returns credential material.

-- 1. Invitation invalidation no longer consults a connection row: a
-- scheduled appointment with a usable recipient (or an existing Google
-- event) is simply pending; the Edge Function reports failure honestly
-- when Google rejects the request.
create or replace function internal.invalidate_invitation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  has_email boolean;
begin
  if tg_table_name = 'patients' then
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
  new.invitation_status := 'pending';
  return new;
end $$;

-- 2. Reservation no longer reads a connection row or returns credentials.
-- p_account is the fixed clinic calendar identity recorded for auditing.
create or replace function public.begin_google_invitation(p_appointment_id uuid, p_updated_at timestamptz, p_account text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  appt public.appointments;
  recipient text;
  had_event boolean;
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

  update public.appointments set
    google_event_id = coalesce(google_event_id, replace(gen_random_uuid()::text, '-', '')),
    invitation_account = p_account,
    invitation_status = 'pending', invitation_error = null, invitation_started_at = clock_timestamp()
  where id = appt.id returning * into appt;
  return jsonb_build_object(
    'status', 'pending', 'updated_at', appt.updated_at, 'started_at', appt.invitation_started_at,
    'event_id', appt.google_event_id, 'had_event', had_event, 'cancelled', appt.status = 'cancelled',
    'start_at', appt.start_at, 'end_at', appt.end_at, 'email', recipient, 'sent_at', appt.invitation_sent_at
  );
end $$;
revoke all on function public.begin_google_invitation(uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.begin_google_invitation(uuid, timestamptz, text) to service_role;

-- 3. Retire dynamic connection management.
drop function public.disconnect_google_calendar(uuid);
drop function public.upsert_google_calendar_connection(text, text, text, text);
drop function public.consume_google_calendar_oauth_state(text);
drop function public.create_google_calendar_oauth_state(text, uuid);
drop function public.mark_google_calendar_connection_expired(text);
drop function public.get_google_calendar_status();
drop table internal.google_calendar_connections;
drop table internal.google_calendar_oauth_states;
notify pgrst, 'reload schema';
