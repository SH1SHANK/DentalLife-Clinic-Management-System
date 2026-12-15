# Appointment invitations

PostgreSQL owns the schedule. Booking, rescheduling or cancelling commits locally first. With the fixed clinic calendar connection and a patient email, the app requests an invitation through `google-calendar`. Events contain only generic appointment information, timing and the attendee address. Google receives `sendUpdates=all`; acceptance does not prove delivery. Missing email does not prevent booking.

A retry uses the current appointment, stable event identity and conditional updates. Preserve the event reference until Google confirms cancellation. If an operation is interrupted or rejected, review the appointment and use **Retry invitation**. No polling, imports or queued retries occur.

## Fixed connection (no connect/disconnect UI)

The clinic Google account is a fixed backend configuration, not a per-session OAuth connection: one refresh token lives in the `GOOGLE_REFRESH_TOKEN` Edge secret for `GOOGLE_CALENDAR_ACCOUNT_EMAIL`. There are no connection tables, OAuth state rows or callback endpoints. Settings shows read-only connection status only. Staff Google sign-in is a separate Supabase Auth flow.

Rotate the credential by minting a new refresh token (OAuth consent with `prompt=consent` so Google issues a refresh token) and replacing the secret; no code or schema change is needed. Required secrets: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_ACCOUNT_EMAIL`, plus `DENTALLIFE_APP_URL` for the frontend origin. Never put secrets in frontend configuration.

## Consent screen & token lifecycle (owner checklist)

- Publish the OAuth consent screen to **In production**. In Testing
  status, refresh tokens expire after 7 days and present as sudden
  `needs_reauth` failures. An unverified production app with sensitive
  scopes shows a warning screen but works for ≤100 users — sufficient
  for one clinic.
- The current credential holds the `calendar.events` scope on the
  clinic account's primary calendar. Narrowing to
  `calendar.app.created` plus a dedicated secondary calendar would
  limit blast radius (a bug cannot touch personal events) but needs a
  deliberate re-consent and configuration change.
- Google invalidates the oldest refresh token past 100 per
  client+account, and unused tokens after ~6 months. The status check
  in Administration performs a real token exchange (cached 60s), which
  also counts as periodic use; avoid minting fresh tokens casually.
- Surfaced states in Administration → System details: **Connected**,
  **Needs reconnecting** (`invalid_grant` — re-run consent and replace
  the secret), **Connection problem** (transient Google/network
  failure — retry), **Not connected** (secret missing).
