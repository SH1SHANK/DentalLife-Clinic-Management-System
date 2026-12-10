create function public.get_dashboard_snapshot(
  p_today_start timestamptz,
  p_tomorrow_start timestamptz,
  p_week_end timestamptz,
  p_registered_since timestamptz,
  p_include_access_requests boolean
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with appointments as (
    select a.id, a.patient_id, a.start_at, a.end_at, a.status, a.reason
    from public.appointments a
    where a.start_at >= p_today_start and a.start_at < p_week_end
      and (a.start_at < p_tomorrow_start or a.status = 'scheduled')
  ), visible_appointments as (
    select * from appointments where start_at < p_tomorrow_start
    union all
    (select * from appointments where start_at >= p_tomorrow_start order by start_at, id limit 5)
  ), appointment_summary as (
    select jsonb_agg(to_jsonb(a) || jsonb_build_object('patients',
             jsonb_build_object('full_name', p.full_name, 'op_number', p.op_number))
           order by a.start_at, a.id) filter (where a.start_at < p_tomorrow_start) as today,
           jsonb_agg(to_jsonb(a) || jsonb_build_object('patients',
             jsonb_build_object('full_name', p.full_name, 'op_number', p.op_number))
           order by a.start_at, a.id) filter (where a.start_at >= p_tomorrow_start) as upcoming
    from visible_appointments a
    left join public.patients p on p.id = a.patient_id
  ), patient_counts as (
    select count(*) as active,
           count(*) filter (where p.created_at >= p_registered_since) as registered
    from public.patients p where p.archived_at is null
  ), pending_requests as (
    select r.id, r.full_name, r.designation, r.requested_at
    from public.access_requests r
    where p_include_access_requests and (select internal.is_clinic_admin())
      and r.status = 'pending'
  )
  select jsonb_build_object(
    'todayRows', coalesce(a.today, '[]'::jsonb),
    'upcomingRows', coalesce(a.upcoming, '[]'::jsonb),
    'upcomingCount', (select count(*) from appointments where start_at >= p_tomorrow_start),
    'activePatients', p.active,
    'registeredThisWeek', p.registered,
    'recentRegistrations', coalesce((
      select jsonb_agg(r order by r.created_at desc, r.id)
      from (select id, full_name, op_number, created_at from public.patients
        where archived_at is null order by created_at desc, id limit 5) r
    ), '[]'::jsonb),
    'pendingAccess', case when p_include_access_requests and (select internal.is_clinic_admin()) then coalesce((
      select jsonb_agg(r order by r.requested_at desc, r.id)
      from (select * from pending_requests order by requested_at desc, id limit 3) r
    ), '[]'::jsonb) end,
    'pendingAccessCount', (select count(*) from pending_requests)
  )
  from appointment_summary a cross join patient_counts p;
$$;

revoke execute on function public.get_dashboard_snapshot(timestamptz, timestamptz, timestamptz, timestamptz, boolean)
from public, anon, authenticated;
grant execute on function public.get_dashboard_snapshot(timestamptz, timestamptz, timestamptz, timestamptz, boolean)
to authenticated;
