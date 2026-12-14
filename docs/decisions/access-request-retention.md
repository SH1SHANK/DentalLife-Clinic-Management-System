# Access-Request Abuse & Retention — Operator Decision Package (Phase 11.8)

Status: **decision required.** No automatic purge of staff applications.

## Current state (updated 2026-12-15 — supersedes the Phase 11.8 snapshot below)

- `submit_access_request` is **service-role only** (migration
  `20261214161912`); the public path is the `submit-access-request`
  Edge Function (`verify_jwt: false`) with quota/locking in the RPC.
- Requests are password-free; approval issues an onboarding invitation
  and membership activates only when the invitee accepts it.
- Retention/decision status below is unchanged: **still open** —
  terminal and stale rows are retained; no purge is implemented.

## Original Phase 11.8 snapshot (historical)

- Anonymous RPC (`anon` execute granted), atomic under
  `pg_advisory_xact_lock`; per-call payloads are size-capped before
  normalization; control characters rejected.
- **Global** quota: max 20 submissions per rolling 5 minutes (all callers
  combined — Postgres has no trustworthy client IP, and nothing in the
  request path supplies one).
- Privacy-preserving short-circuits: existing members and already-pending
  emails receive the identical generic confirmation; nothing reveals
  whether an email belongs to a staff account.
- Per-email dedupe: a pending request (or one submitted within 15 minutes)
  for the same email returns the generic confirmation without inserting.
- Terminal rows (approved/rejected) and stale pending rows are **retained
  indefinitely** in `access_requests`.

## Residual risks

1. **Quota-exhaustion availability risk (bounded, self-healing).** An
   anonymous flooder can burn the 20-per-5-minutes global window with
   distinct emails; legitimate requests then receive `rate_limited` until
   the window slides (≤5 minutes). Impact: delayed staff onboarding during
   an attack, no data exposure. Worst-case growth is capped by the same
   quota: ≤5,760 rows/day.
2. **Retention/privacy risk.** Names, emails and designations of people who
   never became staff accumulate without a deletion horizon — a data-
   minimisation liability, not a security breach vector.
3. **No alerting.** Nothing notifies the operator that the quota is being
   burned or that pending volume is abnormal.

## Options (operator to choose; none implemented without approval)

| Option | What changes | Cost/effort | Privacy notes |
| --- | --- | --- | --- |
| A. Accept & monitor | Keep RPC; add a weekly pending-volume check (manual SQL) and review this decision quarterly | Zero engineering | Retention risk remains |
| B. Retention job (recommended first step) | Scheduled deletion of eligible **terminal** requests (approved/rejected) after **30 days**, plus lightweight aggregate abuse monitoring (counts only); audit count before first run | One migration + pg_cron/service schedule; needs explicit approval (destructive) | Reduces stored PII; keep aggregates |
| C. Bot resistance at ingress | Cloudflare Turnstile token verified server-side (Edge Function proxy holding the secret, or a `cf-turnstile` header check in an Edge wrapper) before calling the RPC; per-IP rate limit via trusted `CF-Connecting-IP` | New Edge Function + keys + frontend widget; free tier suffices | No third-party tracking; IP used transiently for rate limiting only, not stored |
| D. Per-email + global tightening | Lower global cap, add per-email hourly cap | Small migration | Does not stop distinct-email flooding |

Rejected in Phase 10/11.8 scope: CAPTCHA (friction/privacy), paid bot
services, and any destructive retention without approval.

## Recommendation

Approve **B** (retention with the stated horizons) plus the monitoring half
of **A** now; defer **C** until either (i) abuse of the quota is observed in
practice, or (ii) staff onboarding volume makes the 5-minute shared window
operationally painful. Revisit if `access_requests` growth or
`rate_limited` outcomes appear in logs.

## Decision record

- Date decided: _pending operator approval_
- Option chosen: _pending_
- Retention horizons if B: proposed 30-day terminal retention (approved
  here as the proposal to ratify; still **not implemented** without approval)
