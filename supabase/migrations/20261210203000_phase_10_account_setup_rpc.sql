create function internal.complete_clinic_account_setup(
  p_actor_id uuid, p_full_name text, p_phone text, p_designation text
)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_role text;
  v_profile public.users%rowtype;
  v_email text;
begin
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
revoke execute on function internal.complete_clinic_account_setup(uuid, text, text, text)
  from public, anon, authenticated, service_role;

-- Rolling compatibility for older deployed account-setup Edge Functions.
create or replace function public.complete_account_setup_tx(
  p_actor_id uuid, p_full_name text, p_phone text, p_designation text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform internal.assert_service_role();
  return internal.complete_clinic_account_setup(p_actor_id, p_full_name, p_phone, p_designation);
end;
$$;

create function public.complete_my_account_setup(p_full_name text, p_phone text, p_designation text)
returns jsonb language sql security definer set search_path = '' as $$
  select internal.complete_clinic_account_setup(auth.uid(), p_full_name, p_phone, p_designation);
$$;
revoke execute on function public.complete_my_account_setup(text, text, text) from public, anon, authenticated;
grant execute on function public.complete_my_account_setup(text, text, text) to authenticated;
