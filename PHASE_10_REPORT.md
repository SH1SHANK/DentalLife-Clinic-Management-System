# Phase 10 — Extreme Optimization and Radical Simplification

## Phase 9.5 production compatibility

The baseline revision is `b87a4832c923da4edb89253c50ec9760dde227c7`, the merge of [Phase 9.4](https://github.com/SH1SHANK/DentalLife-Clinic-Management-System/pull/7). The [CI run for that revision](https://github.com/SH1SHANK/DentalLife-Clinic-Management-System/actions/runs/48548263361) passed all three jobs, including fresh migration replay, generated type drift, and the 662-check regression inventory.

| Regression suite | Checks |
| --- | ---: |
| Vitest | 227 |
| Deno | 45 |
| pgTAP | 215 |
| Administrative concurrency | 87 |
| Auth ban compatibility | 20 |
| Scheduling concurrency | 19 |
| Patient-file worker and Storage integration | 32 |
| Playwright | 17 |
| **Total** | **662** |

The same inventory passed on an isolated macOS Supabase stack. The local run also passed frontend lint, architecture checks, strict typecheck and build, all Edge Function entrypoint typechecks, the backend dependency check, and exact generated-type comparison. Lint emitted warnings and exited successfully. The Storage integration exercised authenticated `pg_cron` → `pg_net` → Edge Function delivery end to end.

For the forward-upgrade check, the disposable stack was reset through `20261210170000` and seeded with the canonical synthetic data. After `supabase migration up` applied `20261210180000`, row counts and order-independent row fingerprints matched for 12 tables in total, covering the public application tables and the internal audit relation. All 215 pgTAP assertions passed again on the upgraded database.

On 10 December 2026, production reported every one of the 26 repository migration versions through `20261210180000` and all 16 expected Edge Function slugs as active. The five endpoints that authenticate outside gateway JWT verification had matching hosted and local settings. The migration ledger and function metadata establish inventory parity. Hosted worker delivery remains unverified.

The scheduler checks Vault before calling `pg_net`. Hosted worker configuration and ordinary scheduled delivery need operator verification. Hosted secret readiness and short-window telemetry counts were shared through the private project task.

### Gate to close

1. Obtain explicit approval for production worker configuration and its effect on the existing Calendar and patient-file schedules.
2. Establish separate matching credentials for each worker across Edge Function secrets and Vault. Confirm the target project URL and populate its Vault entry last, since the URL enables dispatch. Verify credential presence without returning values.
3. Observe ordinary scheduled dispatch, authenticated worker response and queue health using aggregate metadata. Use the disposable local stack for synthetic failures and Storage lifecycle checks.
4. Record the hosted result and capture the comparable local Phase 10 baseline before applying optimizations. Benchmark with synthetic data and preserve all regression coverage.

Production checks used migration metadata, Edge Function settings, and aggregate SQL. Production configuration and data were left untouched.

## Supabase Free-tier resource budget

| Resource | Published Free limit |
| --- | --- |
| Database size | 500 MB per project |
| File storage | 1 GB |
| Uncached / cached egress | 5 GB each |
| Edge Function invocations | 500,000 |
| Monthly active users | 50,000 |
| Realtime | 2 million messages, 200 peak connections |
| Platform log retention | 1 day |
| Platform log ingest | 1 GB included under the published pricing model |

Quota sources verified on 10 December 2026. The private task holds the read-only database and Storage snapshot. Billing-cycle usage remains to be verified from the organization dashboard. Supabase lists Logs Ingest as not yet billed. [Billing quotas](https://supabase.com/docs/guides/platform/billing-on-supabase) · [Cached and uncached egress](https://supabase.com/kb/faqs/platform/egress-cost) · [Platform log retention](https://supabase.com/docs/guides/observability/logs) · [Log ingest](https://supabase.com/docs/guides/platform/manage-your-usage/logs-ingest)

## Operational findings before optimization

Phase 9.4 configures a daily telemetry prune at 30 days with a 50,000-row cap. The Phase 10 requirement is 48 hours by default and at most 72 hours for application-owned operational telemetry. Clinical revision history and security audit records have separate retention requirements.

Google Calendar, patient-file cleanup, and patient-file reconciliation have one-minute, hourly, and daily schedules respectively. At one HTTP dispatch per tick with usable credentials, their combined schedule permits 1,465 scheduled calls per day or 43,950 per 30-day month, about 8.8% of the published monthly invocation quota. This projection excludes interactive calls and assumes uninterrupted scheduling. Missing Vault configuration causes the scheduler to return before sending HTTP. The fourth cron job prunes telemetry with a database call.

## Phase 10 acceptance status

Pending Phase 9.5 hosted verification. Architecture and workflow baselines, elimination matrices, synthetic query plans and timings, browser bundle and request measurements, retention changes, before-and-after results, and final Phase 10 PR verification are open. No improvement multipliers have been established.
