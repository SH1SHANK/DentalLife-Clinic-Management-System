-- Phase 9: Fix NULL-coalescing on GUC flags in trigger functions so
-- unset GUCs evaluate to false rather than NULL.

create or replace function internal.enforce_visit_invariants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_allow_amend boolean := coalesce(current_setting('dentallife.allow_visit_amendment', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.patients p where p.id = new.patient_id and p.archived_at is not null) then
      raise exception 'Cannot record a clinical visit for an archived patient';
    end if;
    new.created_by := coalesce(new.created_by, v_uid);
    return new;
  end if;

  new.created_at := old.created_at;
  new.created_by := old.created_by;

  if new.patient_id is distinct from old.patient_id then
    raise exception 'Visit patient_id is immutable';
  end if;
  if new.appointment_id is distinct from old.appointment_id then
    raise exception 'Visit appointment_id is immutable';
  end if;

  if old.finalized_at is not null and not v_allow_amend then
    raise insufficient_privilege using message = 'Finalized clinical visits cannot be edited directly; use amend_visit()';
  end if;

  return new;
end;
$$;

create or replace function public.enforce_clinic_member_invariants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_transfer_allowed boolean := coalesce(current_setting('dentallife.allow_super_admin_transfer', true), '') = 'on';
begin
  if new.role = 'super_admin' and new.status <> 'active' then
    raise exception 'A Super Admin membership must remain active';
  end if;

  if tg_op = 'UPDATE' and old.role = 'super_admin' and old.status = 'active' and not v_transfer_allowed then
    if new.role <> 'super_admin' or new.status <> 'active' then
      raise exception 'The active Super Admin account cannot be demoted or deactivated directly; use ownership transfer';
    end if;
  end if;

  if tg_op = 'INSERT' and new.role = 'super_admin' and not v_transfer_allowed then
    if exists (
      select 1 from public.clinic_members
      where clinic_id = new.clinic_id
        and role = 'super_admin'
        and status = 'active'
    ) then
      raise exception 'An active Super Admin already exists';
    end if;
  end if;

  return new;
end;
$$;
