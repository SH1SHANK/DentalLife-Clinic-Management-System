-- Support requests: private, staff-submitted help/bug reports.
--
-- The message column is user-authored free text and lives ONLY in
-- this table (developer triage via the Supabase dashboard, service
-- role). It must never be sent to analytics: telemetry emits only
-- the structured category/status enums (see the support-notify
-- Edge Function). Submitted from the authenticated app only;
-- public access requests remain a separate flow
-- (public.access_requests).

create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  category text not null
    check (category in ('bug', 'how_to', 'feature_request', 'other')),
  message text not null
    check (char_length(message) between 1 and 2000),
  status text not null default 'new'
    check (status in ('new', 'acknowledged', 'resolved')),
  staff_id uuid references auth.users (id) on delete set null,
  source text not null default 'in_app'
    check (source in ('in_app'))
);

comment on table public.support_requests is
  'Staff-submitted support requests. Developer triage happens in the Supabase dashboard (service role), never through clinic app permissions.';

alter table public.support_requests enable row level security;

-- Insert-only for app clients: an active staff member filing as
-- themselves. No select/update/delete policies for authenticated
-- (dashboard/service-role access only).
drop policy if exists support_requests_insert on public.support_requests;
create policy support_requests_insert on public.support_requests
  for insert to authenticated
  with check (staff_id = auth.uid() and internal.staff_role() is not null);

create index if not exists support_requests_created_at_idx
  on public.support_requests (created_at desc);

drop trigger if exists support_requests_set_updated_at on public.support_requests;
create trigger support_requests_set_updated_at
  before update on public.support_requests
  for each row execute function public.set_updated_at();

-- Developer notification + structured status analytics via the
-- support-notify Edge Function. Fires on insert and on status
-- transitions only. No-ops silently until the owner configures
-- the vault secrets below (requests persist regardless).
create or replace function public.notify_support_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  webhook_secret text;
  notify_url text;
begin
  select decrypted_secret into webhook_secret
    from vault.decrypted_secrets where name = 'support_webhook_secret';
  select decrypted_secret into notify_url
    from vault.decrypted_secrets where name = 'support_notify_url';
  if webhook_secret is null or notify_url is null then
    return coalesce(new, old);
  end if;
  perform net.http_post(
    url := notify_url,
    body := jsonb_build_object(
      'type', TG_OP,
      'record', to_jsonb(coalesce(new, old)),
      'old_record', case when TG_OP = 'UPDATE' then to_jsonb(old) else null end
    ),
    params := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-webhook-secret', webhook_secret
    )
  );
  return coalesce(new, old);
end;
$$;

-- (TG_OP is only available inside the function body, so insert and
-- status-update get separate triggers.)
drop trigger if exists support_requests_notify_insert on public.support_requests;
create trigger support_requests_notify_insert
  after insert on public.support_requests
  for each row execute function public.notify_support_request();

drop trigger if exists support_requests_notify_update on public.support_requests;
create trigger support_requests_notify_update
  after update of status on public.support_requests
  for each row
  when (old.status is distinct from new.status)
  execute function public.notify_support_request();
