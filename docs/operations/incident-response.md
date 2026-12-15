# Incident response

Symptom → first move. Account-compromise steps live in
[SECURITY.md](../SECURITY.md) (Super Admin recovery) and take precedence.

## Site down / errors everywhere

1. Check Supabase and Cloudflare status dashboards.
2. Edge errors: `supabase logs --service edge --level error --remote=<ref>`
   (counts + function names only; never paste log payloads with patient data).
3. Roll back the frontend in Pages to the previous deployment if a fresh
   deploy correlates with the outage (see
   [release procedure](../RELEASE_PROCEDURE.md) rollback rules — including
   the `authorize_staff` forward-recovery caveat).

## Production errors / spikes (PostHog)

Start in PostHog Error Tracking (or the GitHub alert issue / weekly
digest): check `source`, `release`, route template, and diagnostic
id; correlate with Logs by operation/outcome around first-seen; match
the release to the deploy before theorizing. Full procedure:
[POSTHOG.md](../POSTHOG.md#phase-7--logs-tracing-alerts--automated-operations).
Clinic Super Admins have no role in this loop (developer-only).

## Service worker wedged (`ERR_FAILED`, stale app, MIME module errors)

Reproduce the state first (registration + cache counts), then:
unregister the SW and delete `workbox-precache-*` caches for the origin,
reload. The navigation handler falls back to network when the precache is
missing, so a healthy deployment recovers in one reload. Capture a
sanitized diagnostic report from any error screen before clearing
(Technical details → Copy) — it contains no secrets or patient data.

## Suspected account compromise

1. Deactivate the account (Team & Access) and revoke sessions
   (Profile → Security & Devices → Sign out everywhere).
2. If the Super Admin account is affected, follow break-glass recovery
   in [SECURITY.md](../SECURITY.md) immediately.
3. Rotate any plausibly exposed secrets; redeploy affected Edge Functions.
4. Review `internal.audit_logs` in the dashboard SQL editor.

## File preview/upload failures

Check (in order): member still active → Edge logs for `patient-files-r2` →
R2 bucket/credentials in Supabase secrets → CSP console errors. Never
paste presigned URLs into tickets or chat; they are bearer capabilities.

## Google Calendar invitations failing

Appointments themselves are unaffected (PostgreSQL owns the schedule).
Check invitation state on the appointment, Edge logs for
`google-calendar`, and token freshness — rotation steps are in
[GOOGLE_CALENDAR.md](../GOOGLE_CALENDAR.md).

## Data questions ("was this record changed?")

Use the record's amendment history (Visits) and Team & Access › Activity.
Never edit audit records. For anything beyond read-only inspection,
stop and agree the change explicitly before touching production data.
