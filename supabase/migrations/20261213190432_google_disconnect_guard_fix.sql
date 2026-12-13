-- Phase 12.2 bootstrap: disconnect_google_calendar deletes all OAuth
-- states unconditionally; hosted Postgres rejects DELETE without WHERE.
-- Semantically identical with WHERE true. Superseded by the fixed-
-- connection cutover migration that follows.

create or replace function public.disconnect_google_calendar(p_actor_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor_role text; credential jsonb;
begin
  perform internal.assert_service_role();
  actor_role := internal.lock_staff_admin(p_actor_id);
  delete from internal.google_calendar_oauth_states where true;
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
revoke all on function public.disconnect_google_calendar(uuid) from public, anon, authenticated;
grant execute on function public.disconnect_google_calendar(uuid) to service_role;
