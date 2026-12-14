# ADR-0007: Fixed Google credential for one-way calendar invitations

## Status
Accepted (inferred from implementation; written 2026-12-15)

## Context
Google Calendar is a courtesy layer: patients receive invitations, but
the appointment record lives in PostgreSQL. A managed OAuth connection
table, sync queue, and worker (the Phase 9 design) added failure modes
and secret-handling surface for a single clinic with one calendar.

## Decision
One fixed clinic Google account, configured purely from Edge secrets
(`GOOGLE_REFRESH_TOKEN` + `GOOGLE_CALENDAR_ACCOUNT_EMAIL`). The app
sends one-way invitations/cancellations best-effort; `begin_google_invitation`
guards conditional state; payloads carry timing + attendee email only.
There are no connection tables, OAuth callback endpoints, polling, or
sync jobs. Token rotation means re-running consent as the clinic
account and replacing the secret.

## Tradeoffs
- Single point of credential failure — but failures degrade to
  "no invitation sent," never to a corrupted schedule.
- No per-staff calendars: invitations always come from the clinic
  account, which matches how the practice books.

## Consequences
Google sign-in (Supabase Auth) is a completely separate integration
with its own configuration; nothing here should be conflated with it.

## Revisit if
Staff ever need personal-calendar sync — that is a new integration
design, not an extension of this one.
