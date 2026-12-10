create function public.get_google_calendar_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.clinic_members m
    join auth.users u on u.id = m.user_id
    where m.user_id = (select auth.uid())
      and m.clinic_id = '00000000-0000-0000-0000-000000000001'
      and m.role in ('admin', 'super_admin')
      and m.status = 'active'
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
  ) then
    raise sqlstate 'PT403' using message = 'Administrator access required';
  end if;

  return (
    select jsonb_build_object(
      'connected', coalesce(c.status = 'connected', false),
      'status', coalesce(c.status, 'not_connected'),
      'account_email', c.account_email,
      'last_synced_at', c.last_synced_at,
      'error', c.last_error
    )
    from (values (1)) connection(id)
    left join internal.google_calendar_connections c on c.id = connection.id
  );
end;
$$;

revoke execute on function public.get_google_calendar_status() from public, anon, authenticated;
grant execute on function public.get_google_calendar_status() to authenticated;
