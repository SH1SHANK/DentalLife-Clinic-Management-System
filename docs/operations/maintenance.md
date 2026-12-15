# Maintenance programme

Deliberately lightweight. DentalLife runs on managed infrastructure
(Supabase, Cloudflare); maintenance is review-and-respond, not a platform
team.

## Cadence

| Cadence | Check | How |
| --- | --- | --- |
| Weekly | App availability + Edge errors | Open the production site; `supabase logs --service edge --level error --remote` (expect zero); glance at GitHub Actions runs |
| Monthly | Dependency & advisor review | `npm audit --omit=dev`; Supabase advisors (security/performance); bump patch dependencies only, re-run `npm run verify` |
| Quarterly | Restore drill | Restore the latest available Supabase backup/PITR point into an *isolated* project (never over production), verify row counts and one patient file's download round-trip, then record the date and result in the drill log below |
| Quarterly | Google token rotation test | Mint a fresh refresh token (consent with `prompt=consent`), replace `GOOGLE_REFRESH_TOKEN`, confirm Administration → System details shows Connected, and send one test invitation from an appointment |
| Quarterly | Super Admin recovery drill | Follow the break-glass checklist in [SECURITY.md](../SECURITY.md): confirm dashboard access, passkey list, and password-reset delivery on a non-production identity |
| Per release | Full gates + live verification | [Release procedure](../RELEASE_PROCEDURE.md) end to end |

## Drill log

- 2026-12-15 — Restore drill: **not yet performed** (known residual risk, see `PRODUCTION_READINESS.md`). Google token rotation: not yet performed.

## Branch and release model

- `main` is the only production source branch (fast-forward
  consolidated 15 Dec 2026; published history is never rewritten).
  Cloudflare Pages is a Direct Upload project (no Git provider), so
  pushing `main` never auto-deploys; releases ship only via the
  release procedure's explicit wrangler upload from a verified tree.
- Feature work uses short-lived branches merged to `main`; releases
  are annotated SemVer tags (`vX.Y.Z`) on the exact deployed commit,
  with GitHub Release notes summarizing the product (not phase
  history).
- Pruning rule: a branch may be deleted only when it is a full
  ancestor of `main` (zero unique commits), has no open PR, and is
  not referenced by an active deployment. The completed phase
  branches were pruned under this rule at consolidation (PR-29 in
  the readiness register).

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
