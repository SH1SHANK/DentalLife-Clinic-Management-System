# Maintenance programme

Deliberately lightweight. DentalLife runs on managed infrastructure
(Supabase, Cloudflare); maintenance is review-and-respond, not a platform
team.

## Cadence

| Cadence | Check | How |
| --- | --- | --- |
| Weekly | App availability + Edge errors | Open the production site; `supabase logs --service edge --level error --remote` (expect zero); glance at GitHub Actions runs |
| Monthly | Dependency & advisor review | `npm audit --omit=dev`; Supabase advisors (security/performance); bump patch dependencies only, re-run `npm run verify` |
| Quarterly | Super Admin recovery drill | Follow the break-glass checklist in [SECURITY.md](../SECURITY.md): confirm dashboard access, passkey list, and password-reset delivery on a non-production identity |
| Per release | Full gates + live verification | [Release procedure](../RELEASE_PROCEDURE.md) end to end |

## Standing rules

- Production schemas/data change only via migrations + the release
  sequence. No ad-hoc SQL against clinical data.
- Secrets rotate by replacement + redeploy of the consuming function;
  values never enter git, chat, or logs.
- The service worker must never cache API/clinical responses — any
  caching change is a security review, not a performance tweak.
- Precache budget (3072 KiB) is a hard build gate; growth is addressed
  by lazy-loading or exclusion with rationale, never by raising it.

## What maintenance deliberately does not include

There is no application-managed backup system, scheduled export, or
restoration pipeline (removed from scope by owner directive — see
[ADR-0006](../decisions/0006-remove-custom-backup.md)). Recovery
capabilities are whatever the Supabase plan provides for the database;
R2 clinical files have no independent-file backup. Incident handling
lives in [incident response](incident-response.md).
