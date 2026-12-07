# DentalLife Security Model

## Authentication & Authorization

- **Single-Clinic, Three-Role Hierarchy**: Supabase Auth manages user sessions with public self-registration disabled (`enable_signup = false`). Authoritative roles (`super_admin`, `admin`, and `staff`) and activation status (`active` / `deactivated`) are stored in `public.users` (mirrored to `public.clinic_members`).
- **Single Permanent Super Admin**: Only `cloud.dentallife@gmail.com` can hold the `super_admin` role, enforced by `users_single_super_admin_idx` and `enforce_user_invariants()`. Super Admin cannot be promoted by users, demoted, deactivated, or deleted.
- **Multiple Admins**: Super Admin can promote `staff` to `admin`, demote `admin` to `staff`, and deactivate/reactivate `admin` accounts. Admins have full clinic and staff-management permissions, but cannot create/modify/deactivate other Admins or Super Admin.
- **Staff Onboarding & Account Setup**: Unauthenticated users submit an access request via `submit-access-request`. After Admin/Super Admin approval (`approve-access-request`), `inviteUserByEmail` sends a link to `/create-account`, where the user sets their password and completes their profile (`complete-account-setup`) without choosing a role.
- **User Profiles & Avatars**: All active users can view and edit their own name, phone, designation, and avatar (`/profile`), change email via Supabase Auth verification, and change password with current-password verification. `user-avatars` storage enforces `{auth.uid()}/{uuid}.{ext}` path ownership.
- **Immediate Deactivation**: `manage-staff` deactivates accounts in `public.users`, `public.clinic_members`, and Supabase Auth (`ban_duration`). Database RLS helpers (`public.is_active_clinic_member()`, `public.is_clinic_admin()`, `public.is_super_admin()`) check `public.users` on every query so deactivated sessions lose access immediately.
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

- `20261207220000_users_profiles_and_super_admin.sql` provisions `cloud.dentallife@gmail.com` as `super_admin` (and existing verified `dentist` accounts as `admin`), with a controlled bootstrap in `current_clinic_access()` when `cloud.dentallife@gmail.com` is email-verified.
- To recover Super Admin access, reset the password for `cloud.dentallife@gmail.com` via Supabase Auth (Dashboard or `resetPasswordForEmail`).

## Google Calendar credentials

- Google OAuth connection management (`connect`, `callback`, `status`, `disconnect`) is restricted to the active `admin` (`cloud.dentallife@gmail.com` clinic administrator). Active `staff` members can trigger appointment sync retries (`google-calendar-retry`) during normal scheduling workflows.
- OAuth state is SHA-256 hashed, bound to the initiating Supabase user, expires after ten minutes, and is consumed once by the callback.
- The refresh token is encrypted with AES-256-GCM using a 32-byte key held only as an Edge Function secret. The private connection and job tables have RLS enabled and no direct `anon` or `authenticated` grants.
- The worker is unauthenticated at the Supabase JWT layer only because Cron invokes it; it requires a separate high-entropy `x-worker-secret` value stored in Edge Function secrets and Supabase Vault. Do not reuse a Supabase service-role key for this header.
- Calendar events contain only the generic title `Dental appointment`, clinic text, appointment times and the patient email as the sole guest. Diagnosis, reason, treatment information and clinical notes are excluded.
- Google Calendar invitations and organizer reminders are best-effort external delivery. Google does not guarantee that every guest receives reminder email at the configured times.
