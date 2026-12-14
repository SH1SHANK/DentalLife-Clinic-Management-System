-- Database-backed clinic settings (singleton row).
--
-- Editable by clinic administrators only (admin / super_admin, enforced in
-- the update RPC and by absence of direct write grants). All active staff
-- may read the settings so booking, calendar and today surfaces stay
-- consistent. The scheduling timezone (Asia/Kolkata), OP-number rules and
-- credential configuration are deliberately NOT settings here: they are
-- deployment-level concerns enforced by code and backend secrets.
-- Every successful update writes an audit event with previous/current rows.
create table public.clinic_settings (
  id boolean primary key check (id),
  clinic_name text not null check (char_length(btrim(clinic_name)) between 1 and 80),
  email text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text check (phone is null or char_length(phone) <= 30),
  opening_time time not null default time '09:00',
  closing_time time not null default time '20:00',
  working_days smallint[] not null default array[1,2,3,4,5,6]::smallint[],
  slot_interval_minutes integer not null default 15 check (slot_interval_minutes in (5,10,15,20,30,60)),
  allow_out_of_hours boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  check (closing_time > opening_time),
  check (cardinality(working_days) >= 1),
  check (working_days <@ array[1,2,3,4,5,6,7]::smallint[])
);

insert into public.clinic_settings (id, clinic_name, email, phone, opening_time, closing_time, working_days, slot_interval_minutes, allow_out_of_hours)
values (true, 'DentalLife', null, null, time '09:00', time '20:00', array[1,2,3,4,5,6]::smallint[], 15, false)
on conflict (id) do nothing;

alter table public.clinic_settings enable row level security;

create policy clinic_settings_read on public.clinic_settings for select to authenticated
  using ((select internal.staff_role()) is not null);

revoke all on public.clinic_settings from public, anon;
grant select on public.clinic_settings to authenticated;

create or replace function public.update_clinic_settings(
  p_clinic_name text, p_email text, p_phone text,
  p_opening_time time, p_closing_time time,
  p_working_days smallint[], p_slot_interval_minutes integer,
  p_allow_out_of_hours boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_role text := internal.staff_role();
  v_old public.clinic_settings;
  v_new public.clinic_settings;
  v_day smallint;
begin
  if v_role is null or v_role not in ('admin', 'super_admin') then
    raise insufficient_privilege using message = 'Only clinic administrators can change clinic settings.';
  end if;
  if p_clinic_name is null or char_length(btrim(p_clinic_name)) not between 1 and 80 then
    raise invalid_parameter_value using message = 'Clinic name must be between 1 and 80 characters.';
  end if;
  if p_email is not null and btrim(p_email) <> '' and btrim(p_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise invalid_parameter_value using message = 'Enter a valid clinic email or leave it blank.';
  end if;
  if p_phone is not null and char_length(btrim(p_phone)) > 30 then
    raise invalid_parameter_value using message = 'Phone number is too long.';
  end if;
  if p_opening_time is null or p_closing_time is null or p_closing_time <= p_opening_time then
    raise invalid_parameter_value using message = 'Closing time must be after opening time.';
  end if;
  if p_working_days is null or cardinality(p_working_days) = 0 then
    raise invalid_parameter_value using message = 'Select at least one working day.';
  end if;
  foreach v_day in array p_working_days loop
    if v_day < 1 or v_day > 7 then
      raise invalid_parameter_value using message = 'Working days must be Monday to Sunday.';
    end if;
  end loop;
  if cardinality(p_working_days) <> (select count(distinct d) from unnest(p_working_days) as d) then
    raise invalid_parameter_value using message = 'Select each working day once.';
  end if;
  if p_slot_interval_minutes is null or p_slot_interval_minutes not in (5,10,15,20,30,60) then
    raise invalid_parameter_value using message = 'Scheduling interval must be 5, 10, 15, 20, 30 or 60 minutes.';
  end if;
  if p_allow_out_of_hours is null then
    raise invalid_parameter_value using message = 'Specify whether out-of-hours booking is allowed.';
  end if;

  select * into v_old from public.clinic_settings where id = true for update;
  if not found then
    raise invalid_parameter_value using message = 'Clinic settings are not initialised.';
  end if;

  update public.clinic_settings set
    clinic_name = btrim(p_clinic_name),
    email = nullif(btrim(p_email), ''),
    phone = nullif(btrim(p_phone), ''),
    opening_time = p_opening_time,
    closing_time = p_closing_time,
    working_days = p_working_days,
    slot_interval_minutes = p_slot_interval_minutes,
    allow_out_of_hours = p_allow_out_of_hours,
    updated_at = now(),
    updated_by = auth.uid()
  where id = true
  returning * into v_new;

  perform internal.log_audit_event(auth.uid(), v_role, 'clinic_settings_updated', 'clinic_settings', 'clinic',
    jsonb_build_object('previous', to_jsonb(v_old), 'current', to_jsonb(v_new)));

  return to_jsonb(v_new);
end;
$$;

revoke execute on function public.update_clinic_settings(text, text, text, time, time, smallint[], integer, boolean) from public, anon;
grant execute on function public.update_clinic_settings(text, text, text, time, time, smallint[], integer, boolean) to authenticated;
