# ADR-0006: Remove custom backup infrastructure from scope

## Status
Accepted — owner directive, 2026-12-15 (supersedes PR-02/PR-27 backup plans)

## Context
A custom application-managed backup system (dedicated R2 bucket,
GitHub Actions exports, setup wizard, restore tooling) was designed
and partially built but never executed end-to-end (no secrets were
ever configured; no restore was ever demonstrated). Maintaining it
would mean owning encryption, scheduling, and recovery verification
indefinitely for a single-clinic deployment.

## Decision
Remove the custom backup implementation entirely: scripts, workflows,
wizard, runbook, and the dedicated bucket (verified empty, then
deleted). This is **not** a claim that backups verified — they never
ran. What remains is whatever Supabase-managed protection the current
plan provides for the database, unchanged by this cleanup. No
replacement backup system is introduced.

## Consequences and residual risk
- Database recovery depends solely on Supabase-managed capabilities
  under the current plan; retention and guarantees are entirely the
  provider's — DentalLife neither holds nor promises recovery.
- Clinical files in Cloudflare R2 are **not** covered by database
  backups. Independent restoration of either store has not been
  demonstrated and must not be assumed.
- Release gates no longer include custom-backup activation. If the
  clinic later requires demonstrable recovery, that is a new,
  explicitly-scoped project (provider-native PITR/export review),
  not a revival of the deleted tooling by default.

## Revisit if
Legal review or client requirements demand demonstrable recovery
objectives (RPO/RTO) — at which point scope them honestly against
provider-native options first.
