create or replace function public.retry_google_calendar_sync(p_appointment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  -- Older deployed Edge Functions retain the service role entry point.
  if auth.role() is distinct from 'service_role' then
    perform internal.lock_clinic_actor(auth.uid(), null, false);
  end if;

  if p_appointment_id is null then
    raise sqlstate 'PT400' using message = 'A valid appointment ID is required.';
  end if;

  select status into v_status from public.appointments where id = p_appointment_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'Appointment not found.';
  end if;

  perform internal.enqueue_google_calendar_sync(
    p_appointment_id, case when v_status = 'cancelled' then 'cancel' else 'sync' end
  );
end;
$$;

grant execute on function public.retry_google_calendar_sync(uuid) to authenticated;
