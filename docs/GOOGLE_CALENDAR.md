# Appointment invitations

PostgreSQL owns the schedule. Booking, rescheduling or cancelling commits locally first. With a connected Google account and patient email, the app requests an invitation through `google-calendar`. Events contain only generic appointment information, timing and the attendee address. Google receives `sendUpdates=all`; acceptance does not prove delivery. Missing email does not prevent booking.

A retry uses the current appointment, stable event identity and conditional updates. Preserve the event reference until Google confirms cancellation. If an operation is interrupted or rejected, review the appointment and use **Retry invitation**. No polling, imports or queued retries occur. Disconnecting the account does not delete existing Google events.

## Administrator setup

Set Edge secrets `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_CALENDAR_ACCOUNT_EMAIL`, `DENTALLIFE_APP_URL` and `GOOGLE_TOKEN_ENCRYPTION_KEY` (base64-encoded 32 random bytes). Retain the encryption key for existing connections. Register the exact callback `https://<project-ref>.supabase.co/functions/v1/google-calendar-callback` on the Google OAuth web client. Never put secrets in frontend configuration.

An administrator connects the designated account in Settings. The callback consumes a hashed, expiring state once, rechecks authorization and verifies the Google account. Only the encrypted refresh credential is retained in the private connection table. Staff sign-in is a separate Supabase Auth flow.
