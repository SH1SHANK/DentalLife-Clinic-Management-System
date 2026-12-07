# DentalLife Security Model

## Authentication & Authorization

- **Single-Clinic, Two-Role Model**: Supabase Auth manages user sessions with public self-registration disabled (`enable_signup = false`). Authoritative roles (`admin` and `staff`) and activation status (`active` / `deactivated`) are stored in `public.clinic_members`.
- **Single Main Admin**: Only `cloud.dentallife@gmail.com` can hold the `admin` role, enforced by database constraints and triggers (`clinic_members_single_active_admin_idx` and `enforce_clinic_member_invariants()`). The Main Admin cannot be demoted, deactivated, or deleted.
- **Staff Onboarding**: Unauthenticated users submit an access request via `submit-access-request`. Requests are stored in `public.access_requests` (`pending`, `approved`, `rejected`). Only the active Main Admin can list, approve (`inviteUserByEmail` + `staff` membership), or reject requests.
- **Immediate Deactivation**: `manage-staff` deactivates staff accounts both in `clinic_members.status = 'deactivated'` and in Supabase Auth (`ban_duration`). Database RLS helpers (`public.is_active_clinic_member()`, `public.is_clinic_admin()`) check `clinic_members` on every query so deactivated sessions lose access immediately.
- **No Service-Role Key in Frontend**: Only the anon/publishable key is used in the browser.
- **Least-Privilege Grants**:
  - `anon` and `public` have all privileges revoked.
  - `authenticated` has `SELECT, INSERT, UPDATE` on `patients`, `appointments`, `visits`, and `treatments` (no `DELETE` on clinical records), `SELECT, INSERT, DELETE` on `patient_files`, and `SELECT` only on `clinics`, `clinic_members`, and `access_requests` (filtered by RLS).

## Private Storage

- Bucket `patient-files` is **private** (`public = false`).
- Object paths are enforced to match `{patient_id}/{uuid}.{extension}`.
- `storage.objects` policies restrict `SELECT`, `INSERT`, `UPDATE`, and `DELETE` to active clinic members (`(select public.is_active_clinic_member())`).
- Access files via short-lived signed URLs only.

## Provisioning & Recovery

- `20261207210000_auth_rbac_and_access_requests.sql` automatically provisions `cloud.dentallife@gmail.com` as the active `admin` if the user exists in `auth.users`.
- To recover Main Admin access if needed, reset the password for `cloud.dentallife@gmail.com` via Supabase Auth (Dashboard or `resetPasswordForEmail`) and verify its `clinic_members` row has `role = 'admin'` and `status = 'active'`.

## Google Calendar credentials

- Google OAuth connection management (`connect`, `callback`, `status`, `disconnect`) is restricted to the active `admin` (`cloud.dentallife@gmail.com` clinic administrator). Active `staff` members can trigger appointment sync retries (`google-calendar-retry`) during normal scheduling workflows.
- OAuth state is SHA-256 hashed, bound to the initiating Supabase user, expires after ten minutes, and is consumed once by the callback.
- The refresh token is encrypted with AES-256-GCM using a 32-byte key held only as an Edge Function secret. The private connection and job tables have RLS enabled and no direct `anon` or `authenticated` grants.
- The worker is unauthenticated at the Supabase JWT layer only because Cron invokes it; it requires a separate high-entropy `x-worker-secret` value stored in Edge Function secrets and Supabase Vault. Do not reuse a Supabase service-role key for this header.
- Calendar events contain only the generic title `Dental appointment`, clinic text, appointment times and the patient email as the sole guest. Diagnosis, reason, treatment information and clinical notes are excluded.
- Google Calendar invitations and organizer reminders are best-effort external delivery. Google does not guarantee that every guest receives reminder email at the configured times.
