create function public.search_active_patients(p_name_pattern text, p_code_pattern text, p_limit integer)
returns table (
  id uuid,
  op_number text,
  full_name text,
  age_years smallint,
  sex text,
  phone text,
  phone_secondary text,
  email text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
set plan_cache_mode = 'force_custom_plan'
as $$
begin
  if not exists (
    select 1
    from public.clinic_members m
    join auth.users u on u.id = m.user_id
    where m.user_id = (select auth.uid())
      and m.clinic_id = '00000000-0000-0000-0000-000000000001'
      and m.status = 'active'
      and m.role in ('staff', 'admin', 'super_admin')
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
  ) then
    raise sqlstate 'PT403' using message = 'Active clinic authorization required.';
  end if;

  return query
  select p.id, p.op_number, p.full_name, p.age_years, p.sex, p.phone, p.phone_secondary,
         p.email, p.created_at, p.updated_at
  from public.patients p
  where p.archived_at is null
    and (p.full_name ilike p_name_pattern or p.op_number ilike p_code_pattern
      or p.phone ilike p_code_pattern or p.phone_secondary ilike p_code_pattern)
  order by p.updated_at desc
  limit greatest(1, least(coalesce(p_limit, 20), 100));
end;
$$;

revoke execute on function public.search_active_patients(text, text, integer) from public, anon, authenticated;
grant execute on function public.search_active_patients(text, text, integer) to authenticated;
