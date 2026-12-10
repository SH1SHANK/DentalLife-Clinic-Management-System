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

The scheduler checks Vault before calling `pg_net`. After operator approval, the worker credentials and scheduler URL were provisioned. The first scheduled Calendar worker and patient-file cleanup requests each returned HTTP 200. Daily reconciliation passed a scheduled authenticated dry run locally. Its next ordinary hosted run was outside the verification window.

### Gate to close

1. Obtain explicit approval for worker configuration and the effect on existing schedules. Approved in the project task.
2. Provision separate matching Edge and Vault credentials. Set the project URL last to enable dispatch. Completed.
3. Confirm ordinary hosted dispatch with aggregate response metadata and exercise the full Storage lifecycle locally. Calendar and cleanup returned HTTP 200, and the local reconciliation test passed.
4. Capture local baselines with synthetic data before changing execution paths. Preserve equivalent regression coverage as tests move between layers.

Production compatibility checks used migration metadata, Edge Function settings, and aggregate SQL. The approved worker configuration was the only management change. No Phase 10 migration or deployment was applied to production.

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

## Local baseline

| Metric | Baseline at `b87a483` |
| --- | ---: |
| Frontend and Edge production source files, excluding generated types | 173 |
| Physical lines in those source files | 21,195 |
| Direct npm production / development dependencies | 35 / 16 |
| Entry and modulepreload JavaScript | 17 files, 1,303,280 bytes raw and 385,379 bytes gzipped |
| Edge Functions | 16 |
| Public / internal tables | 11 / 9 |
| Public / internal columns | 131 / 83 |
| Public / internal routines, including privileged and non-RPC routines | 57 / 29 |
| Public / internal indexes | 42 / 20 |
| User-created triggers / RLS policies | 19 / 23 |
| Dashboard snapshot, staff / administrator | 5 / 6 application requests |

The JavaScript measurement sums the files referenced by the built entry HTML, each gzipped independently. It excludes route chunks loaded dynamically.

The patient directory query uses four `ILIKE` substring predicates, an active patient filter, newest-first ordering, and a 20-row limit. Baseline measurements use authenticated staff RLS, the canonical seed plus synthetic patients, one warmup, and the median of three `EXPLAIN (ANALYZE, BUFFERS)` executions. These timings measure SQL execution inside the database, separately from browser and network latency.

| Added synthetic patients | Selective median | Selective shared buffers hit | Common two-character query |
| ---: | ---: | ---: | ---: |
| 1,000 | 1.105 ms | 25 | 0.615 ms |
| 10,000 | 9.300 ms | 242 | 4.386 ms |
| 100,000 | 93.633 ms | 2,416 | 43.256 ms |

Reproduce from a disposable, canonically seeded stack with `SUPABASE_STACK=<stack> bash scripts/benchmark-patient-search.sh 100000`. The benchmark transaction rolls back every fixture.

## Edge Function changes

| Path | Decision | Verification and cost |
| --- | --- | --- |
| Calendar status | Replace `google-calendar-status` with an authenticated Data API RPC | The browser still makes one request. The Edge invocation and its Auth, membership, and status calls become one authenticated database request. The replacement has eight pgTAP assertions covering status fields, roles, banned users, and deleted users. The original Deno retry assertions remain in place. |
| Calendar OAuth and worker | Retain the runtime | OAuth exchange, token encryption, and Google API calls require the privileged runtime. |
| Patient-file cleanup and reconciliation | Retain the runtime | Cleanup must remove objects through Storage. Database probes may eliminate idle HTTP dispatches where eligibility is authoritative. |
| Access-request review, staff listing, diagnostics, and retry paths | Audit as candidates | Preserve transactional authorization, current Auth ban and deletion checks, conflict behavior, grant isolation, and any supported external callers. |

## Phase 10 acceptance status

The initial Compatibility report is in [draft PR #8](https://github.com/SH1SHANK/DentalLife-Clinic-Management-System/pull/8). The full architecture and workflow audits, telemetry retention changes, remaining optimizations, and final CI remain open. Calendar status has zero Edge invocations on the new path by construction. Production savings and full-suite performance multipliers remain unmeasured.
