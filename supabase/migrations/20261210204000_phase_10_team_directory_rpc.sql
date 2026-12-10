create or replace function public.list_clinic_directory_service()
returns table (
  id uuid, full_name text, email text, phone text, designation text, avatar_url text,
  role text, status text, created_at timestamptz, last_login_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' and not exists (
    select 1 from public.clinic_members m join auth.users u on u.id = m.user_id
    where m.user_id = (select auth.uid())
      and m.clinic_id = '00000000-0000-0000-0000-000000000001'
      and m.status = 'active' and m.role in ('admin', 'super_admin')
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
  ) then
    raise sqlstate 'PT403' using message = 'Administrator access required';
  end if;

  return query
  select u.id, u.full_name, lower(a.email), u.phone, u.designation, u.avatar_url,
    m.role, m.status, u.created_at, u.last_login_at
  from public.clinic_members m
  join public.users u on u.id = m.user_id
  join auth.users a on a.id = m.user_id
  where m.clinic_id = '00000000-0000-0000-0000-000000000001'
  order by u.created_at asc;
end;
$$;

create function public.get_team_directory()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_members jsonb;
begin
  -- This call checks the current administrator before reading either list.
  select coalesce(jsonb_agg(m order by m.created_at), '[]'::jsonb)
  into v_members from public.list_clinic_directory_service() m;

  return jsonb_build_object('members', v_members, 'requests', coalesce((
    select jsonb_agg(r order by r.requested_at desc, r.id)
    from (select id, full_name, email, designation, status, requested_at,
                 reviewed_at, reviewed_by, rejection_reason
      from public.access_requests
      where clinic_id = '00000000-0000-0000-0000-000000000001'
      order by requested_at desc, id limit 200) r
  ), '[]'::jsonb));
end;
$$;
revoke execute on function public.get_team_directory() from public, anon, authenticated;
grant execute on function public.get_team_directory() to authenticated;
