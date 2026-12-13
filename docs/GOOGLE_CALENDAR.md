# Appointment invitations

PostgreSQL owns the schedule. Booking, rescheduling or cancelling commits locally first. With the fixed clinic calendar connection and a patient email, the app requests an invitation through `google-calendar`. Events contain only generic appointment information, timing and the attendee address. Google receives `sendUpdates=all`; acceptance does not prove delivery. Missing email does not prevent booking.

A retry uses the current appointment, stable event identity and conditional updates. Preserve the event reference until Google confirms cancellation. If an operation is interrupted or rejected, review the appointment and use **Retry invitation**. No polling, imports or queued retries occur.

## Fixed connection (no connect/disconnect UI)

The clinic Google account is a fixed backend configuration, not a per-session OAuth connection: one refresh token lives in the `GOOGLE_REFRESH_TOKEN` Edge secret for `GOOGLE_CALENDAR_ACCOUNT_EMAIL`. There are no connection tables, OAuth state rows or callback endpoints. Settings shows read-only connection status only. Staff Google sign-in is a separate Supabase Auth flow.

Rotate the credential by minting a new refresh token (OAuth consent with `prompt=consent` so Google issues a refresh token) and replacing the secret; no code or schema change is needed. Required secrets: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_ACCOUNT_EMAIL`, plus `DENTALLIFE_APP_URL` for the frontend origin. Never put secrets in frontend configuration.
