# Google Calendar Integration

DentalLife remains the source of truth. New appointments, reschedules, cancellations and relevant patient email changes write versioned jobs to a PostgreSQL outbox in the same transaction. A Supabase Cron job invokes an Edge Function worker every minute. Jobs use leases, deterministic Google event IDs and capped exponential retry, so Google downtime does not block appointment entry or create duplicate events.

Events use the `Asia/Kolkata` timezone, a generic `Dental appointment` title, no diagnosis/reason/clinical notes, and the patient as the only attendee when the email looks valid. The event configures a 24-hour email reminder and a 2-hour popup reminder for the organizer. Guest reminder delivery is controlled by Google and is not guaranteed.

## Required server secrets

Set these as Supabase Edge Function secrets. Never add them to Vite environment variables or commit them.

| Secret | Value |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Google OAuth Web client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth Web client secret |
| `GOOGLE_REDIRECT_URI` | `https://<project-ref>.supabase.co/functions/v1/google-calendar-callback` |
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | Base64 of 32 random bytes; generate with `openssl rand -base64 32` |
| `GOOGLE_SYNC_WORKER_SECRET` | Independent high-entropy secret used only by Cron and the worker |
| `DENTALLIFE_APP_URL` | The exact frontend origin, for example `https://clinic.example.com` (or `http://localhost:5173` in local development) |

Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Keep the service role key server-side.

The Google OAuth client must allow the callback URL above as an authorized redirect URI. The integration requests Calendar events access and OpenID email identity so it can verify the required account `cloud.dentallife@gmail.com`.

## Apply and deploy

1. Verify the Supabase project reference before deployment. This repository's local project link and the connected Supabase project inventory did not identify the same DentalLife project; do not deploy to an unverified project.
2. Apply the migration with `supabase db push` only after the correct project is linked, or use `supabase db reset` against the local stack for development.
3. Set the secrets above with `supabase secrets set --project-ref <verified-project-ref> GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... GOOGLE_REDIRECT_URI=... GOOGLE_TOKEN_ENCRYPTION_KEY=... GOOGLE_SYNC_WORKER_SECRET=... DENTALLIFE_APP_URL=...`.
4. Deploy `google-calendar-connect`, `google-calendar-callback`, `google-calendar-disconnect`, and `google-calendar-worker`. Apply the status and retry RPC migrations before rolling out the frontend.
5. Add the project URL and the same worker secret to Vault using the SQL Editor:

   ```sql
   select vault.create_secret('https://<verified-project-ref>.supabase.co', 'dentallife_project_url');
   select vault.create_secret('<same value as GOOGLE_SYNC_WORKER_SECRET>', 'dentallife_google_worker_secret');
   ```

   The migration schedules the Cron job. It returns without invoking the worker until both Vault values exist. The worker uses a dedicated shared secret instead of placing the Supabase service role key in `pg_net` request headers.
6. Open DentalLife Settings and connect the clinic's Google account. Verify the connected account and create a disposable appointment with a test email before production use.

For local development, run `supabase start`, `supabase db reset`, and `supabase functions serve`; set local function secrets in `supabase/functions/.env` (ignored by Git). Google must be configured with the local callback URI if testing the OAuth round trip.

## Sync status and limitations

The appointment detail view shows pending, synced, failed or cancelled status and exposes retry for failed jobs. A missing or invalid patient email does not block the appointment or event; it skips the guest invitation and explains that in the appointment details. Google connection state can become expired after revocation and requires reconnecting.

This migration does not backfill existing appointments into Google Calendar. New appointments and subsequent scheduling or patient-email changes enqueue sync work. DentalLife currently does not permit appointment deletion; cancellation is the supported workflow. Disconnecting Google removes the local token and attempts remote revocation; already created Google events remain in that account's calendar.

No real OAuth authorization or production deployment is performed by this repository change. Apply migrations and deploy only to the verified DentalLife Supabase project.
