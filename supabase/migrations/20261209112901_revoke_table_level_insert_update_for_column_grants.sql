-- Phase 6: Ensure table-level INSERT/UPDATE grants do not override
-- column-level restrictions on public.appointments and public.users.

revoke insert, update on public.appointments from authenticated;
grant insert (patient_id, start_at, end_at, status, reason, notes) on public.appointments to authenticated;
grant update (patient_id, start_at, end_at, status, reason, notes) on public.appointments to authenticated;

revoke insert, update on public.users from authenticated;
grant update (full_name, phone, designation, avatar_url) on public.users to authenticated;
