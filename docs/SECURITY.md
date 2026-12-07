# DentalLife Security Model

## Authentication & Authorization

- **Single-Dentist Model**: Supabase Auth manages the dentist account. Public sign-up (`enable_signup = false`) must be disabled in Supabase Auth settings.
- **Dentist Claim**: Policies require the admin-controlled JWT claim `app_metadata.role = 'dentist'` (`((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'dentist'`). Users cannot self-modify `app_metadata`.
- **No Service-Role Key in Frontend**: Only the anon/publishable key is used in the browser.
- **Least-Privilege Grants**:
  - `anon` and `public` have all privileges revoked.
  - `authenticated` has `SELECT, INSERT, UPDATE` on `patients`, `appointments`, `visits`, and `treatments` (no `DELETE` on clinical records), and `SELECT, INSERT, DELETE` on `patient_files`.

## Private Storage

- Bucket `patient-files` is **private** (`public = false`).
- Object paths are enforced to match `{patient_id}/{uuid}.{extension}`.
- `storage.objects` policies restrict `SELECT`, `INSERT`, `UPDATE`, and `DELETE` to `authenticated` users with `app_metadata.role = 'dentist'`.
- Access files via short-lived signed URLs only.

## Provisioning Requirement

Before production use, provision the dentist's Supabase Auth user and set `app_metadata: { "role": "dentist" }` via the Supabase Admin API or Dashboard, and disable public sign-ups.

## Google Calendar credentials

- Google OAuth access is limited to `cloud.dentallife@gmail.com`; Edge Functions verify the signed-in dentist claim for interactive operations.
- OAuth state is SHA-256 hashed, bound to the initiating Supabase user, expires after ten minutes, and is consumed once by the callback.
- The refresh token is encrypted with AES-256-GCM using a 32-byte key held only as an Edge Function secret. The private connection and job tables have RLS enabled and no direct `anon` or `authenticated` grants.
- The worker is unauthenticated at the Supabase JWT layer only because Cron invokes it; it requires a separate high-entropy `x-worker-secret` value stored in Edge Function secrets and Supabase Vault. Do not reuse a Supabase service-role key for this header.
- Calendar events contain only the generic title `Dental appointment`, clinic text, appointment times and the patient email as the sole guest. Diagnosis, reason, treatment information and clinical notes are excluded.
- Google Calendar invitations and organizer reminders are best-effort external delivery. Google does not guarantee that every guest receives reminder email at the configured times.
