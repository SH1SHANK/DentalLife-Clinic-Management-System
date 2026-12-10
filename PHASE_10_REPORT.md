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

On 10 December 2026, production reported every one of the 26 baseline migration versions through `20261210180000` and all 16 baseline Edge Function slugs as active. The five endpoints that authenticate outside gateway JWT verification had matching hosted and local settings. The migration ledger and function metadata establish inventory parity.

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

| Baseline function | Classification | Phase 10 decision |
| --- | --- | --- |
| `google-calendar-status` | Database read | Replace with `get_google_calendar_status()`, which returns the five display fields after checking current administrator status. |
| `google-calendar-retry` | Database mutation | Invoke the existing `retry_google_calendar_sync()` RPC as the authenticated member. Lock the actor and the appointment before selecting the queue operation. |
| `complete-account-setup` | Database mutation | Use `complete_my_account_setup()`, which resolves the actor from the JWT and calls the same private transaction as the legacy service entry point. |
| `list-access-requests` | Database read | Move to `get_team_directory()` and combine the request list with the staff list. Dashboard reads only its bounded pending-request projection. |
| `reject-access-request` | Database mutation | Use `reject_clinic_access_request()`. Preserve reservation cancellation, reviewer attribution, audit records, idempotence and approval conflicts. |
| `patient-file-retry-deletion` | Database mutation | Use `retry_failed_patient_file_deletion()`. Preserve lease reset, failed-only eligibility and administrator authorization under the existing locks. |
| `operational-diagnostics` | Database read | Use the no-argument `get_operational_diagnostics()` RPC. Its actor comes from the JWT and diagnostics exclude expired telemetry. |
| `google-calendar-connect` | OAuth setup | Retain server-owned redirect configuration, random state issuance and the existing callback handoff. |
| `google-calendar-callback` | External OAuth integration | Retain Google token exchange, account restrictions and refresh-token encryption. |
| `google-calendar-disconnect` | External OAuth integration | Retain best-effort Google token revocation and secret isolation. |
| `google-calendar-worker` | External API worker | Retain Google HTTP I/O, generation fencing and backoff. Gate dispatch on ready work. |
| `patient-file-cleanup` | Privileged Storage worker | Retain authoritative Storage API deletion and lease fencing. Gate dispatch on ready jobs. |
| `patient-file-reconciliation` | Privileged Storage worker | Retain the bounded daily dry run and independent checks for objects missing SQL metadata. |
| `approve-access-request` | Privileged Auth operation | Retain Auth Admin invitation and interrupted-invitation recovery. |
| `manage-staff` | Privileged Auth operation | Retain direct staff provisioning and administrative mutation compatibility. The current Team UI reads through the directory RPC. |
| `submit-access-request` | Public ingress | Retain validation, rate limits, duplicate-account privacy and the unauthenticated contract. |

The phase removes seven of sixteen repository entrypoints, a **43.75%** reduction. The production rollout keeps the retired endpoints callable until frontend and operator cutover has been verified and hosted deletion has been approved.

## Results

### Patient search

| Added synthetic patients | Selective SQL before | Selective SQL after | Speedup | Common substring before → after |
| ---: | ---: | ---: | ---: | ---: |
| 1,000 | 1.105 ms | 1.103 ms | 1.00× | 0.615 → 0.299 ms |
| 10,000 | 9.300 ms | 0.177 ms | 52.5× | 4.386 → 0.177 ms |
| 100,000 | 93.633 ms | 0.180 ms | 520× | 43.256 → 0.175 ms |

The indexed RPC timing includes the authorization check and excludes network and UI work. The common substring is a single sample of a term present in almost all synthetic names. It tests whether the recent-order index can stop early. The selective path uses the median of three warm timings.

At 100,000 added patients, the baseline `Seq Scan` discarded 100,011 rows and touched 2,416 shared buffers. The equivalent selective inner query uses `BitmapOr` across four scans of one partial GIN index, followed by a `Bitmap Heap Scan`. The authenticated RPC measured 96 shared buffer hits, about 96% fewer. The unfiltered recent list used `patients_active_recent_idx` and took 0.067 ms in the same fixture. The patient search RLS policy prevented the GIN index from being selected by the original API query, so the RPC checks membership, bans and deletion state explicitly before entering the fixed, bounded projection. [PostgreSQL trigram indexes](https://www.postgresql.org/docs/17/pgtrgm.html)

At 10,000 added patients the two indexes occupied about 2.06 MB after rebuild. At 100,000 they occupied about 12.14 MB. The GIN index increases write work on indexed fields, and indexing `updated_at` requires index maintenance on ordinary patient edits. These costs buy bounded recent-list reads and allow PostgreSQL to choose between matching rare terms and stopping early on common ones.

### Other database workloads

Single `EXPLAIN (ANALYZE, BUFFERS)` samples on separate, disposable baseline and implementation stacks. The same script inserts 10,000 synthetic appointments and visits and rolls back all fixtures. Values below 1 ms are useful for plan comparison and are sensitive to process scheduling and cache state.

| Workload | Before | After | Plan or behavior |
| --- | ---: | ---: | --- |
| Visit summaries for one patient | 0.117 ms | 0.130 ms | `visits_patient_date_idx` returns 10 rows in both runs. |
| Appointment day range | 0.485 ms | 0.531 ms | Six matching appointment start times in the synthetic range. |
| Current clinic membership | 0.221 ms | 0.240 ms | Existing authorization RPC. |
| Dashboard snapshot | Separate reads | 1.508 ms | One security-invoker RPC and one consistent snapshot. |
| File reconciliation reservation page | 1.068 ms | 0.543 ms | Empty-eligible-queue sample. |
| Administrative diagnostics | 4.182 ms | 2.112 ms | Synthetic Calendar queue and bounded recent telemetry. |
| Calendar queue candidates | 0.008 ms | 0.009 ms | Existing claim index returns 10 candidates. The probe takes no lease. |

```bash
SUPABASE_STACK=<stack> bash scripts/benchmark-clinic-reads.sh
SUPABASE_STACK=<stack> bash scripts/benchmark-patient-search.sh 100000
SUPABASE_STACK=<stack> bash scripts/inventory-clinic-schema.sh
```

### Browser and requests

| Workflow or resource | Before | After |
| --- | ---: | ---: |
| Raw entry JavaScript | 1,303,280 B | 565,765 B, down 56.6% |
| Gzipped entry JavaScript | 385,379 B | 172,970 B, down 55.1% |
| JavaScript in entry HTML including modulepreloads | 17 files | 1 file |
| Dashboard application requests, staff | 5 | 1, down 80% |
| Dashboard application requests, administrator | 6 | 1, down 83.3% |
| Team directory application requests | 2 | 1, down 50% |
| Observed Admin transition from Patients to Overview, including one overlapping patients request | 7 | 2, down 71.4% |
| Warm Overview transition to visible metrics | 291.9 ms | 189.3 ms, down 35.1% |
| Warm Patients transition to visible seeded row | 32.9 ms | 33.8 ms |
| Retained Chromium JavaScript heap on the Overview after GC | 8,559,536 B | 8,314,900 B, down 2.9% |

The authenticated shell loads behind the authentication guard. Vite follows actual import boundaries for shared chunks. The initial build still warns about the entry chunk exceeding 500 kB before compression. The dashboard returns at most five upcoming rows, five new registrations and three pending requests, with exact totals computed in SQL.

Browser timings are medians of seven warm transitions on macOS Chromium using separate local builds and canonical synthetic databases. The timer includes Playwright's click and visibility checks. Heap figures cover retained JavaScript objects, apart from browser process memory. Run `SUPABASE_STACK=<stack> node scripts/benchmark-workspace.mjs <checkout>` with the target revision's packages installed. React render counts and production transfer bytes have no comparable measurements in this pass.

Calendar and dashboard code previously constructed two timezone formatters per appointment timestamp. Reusing the locale and timezone formatters reduced a warm 1,000-timestamp conversion from 49.223 ms to 2.029 ms in Node.js 26 on macOS, a **24.3×** speedup. All 1,000 formatted results matched the baseline. This measures date conversion, independent of React render or network time. The calendar lane allocator keeps the simple lowest-free-lane rule. Its scan is bounded by the number of simultaneous display events, and the database excludes overlap among scheduled appointments. [MDN formatter reuse guidance](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/toLocaleDateString)

### Background work and telemetry

1. An empty Calendar or cleanup queue emitted one HTTP submission per scheduler tick in the baseline. The modified cron commands emitted zero HTTP submissions with the same empty fixtures, and they still submitted work for expired leases. Database probes keep the existing one-minute and hourly retry opportunities.
2. At steady idle, the configured schedule goes from 1,465 potential HTTP dispatches per day to one daily reconciliation. This projects **99.93% fewer idle Edge dispatches**, or 43,920 avoided per 30-day month. Active clinic work will lower the reduction. This projection excludes interactive requests and counts the database scheduler ticks separately from Edge invocations.
3. Successful runs produced scheduler telemetry and worker telemetry for paths that processed work. Tests confirm zero new application telemetry rows for successful dispatch and routine success RPC calls after the change. Failures remain visible through bounded warning/error rows and `pg_net` delivery results, with response request IDs correlated to the runtime in the Storage integration suite. Billing-cycle log ingestion savings remain unmeasured.
4. The hourly cleanup removes application telemetry and DentalLife cron history after 48 hours. Diagnostics also omit older telemetry if scheduler cleanup falls behind. Platform-managed logs have their own limits. PostgreSQL can reuse pages freed by deletion, so the relation's byte size may lag the row reduction. Clinical and security audit rows have independent retention.

### Schema, dependencies and retained complexity

The full local catalogs include columns, constraints, indexes, routines, triggers, Storage and database policies, and cron jobs. [Baseline inventory](docs/phase-10/schema-before.csv) · [Phase 10 inventory](docs/phase-10/schema-after.csv)

| Scope | Before | After |
| --- | ---: | ---: |
| Frontend and Edge production files, excluding generated types | 173 | 166 |
| Physical lines in those files | 21,195 | 20,768, down 2.0% |
| Public / internal routines | 57 / 29 | 65 / 34 |
| Public / internal indexes | 42 / 20 | 44 / 18 |
| Tables / columns / constraints | 20 / 214 / 107 | 20 / 214 / 107 |
| User-created triggers / RLS policies including Storage | 19 / 29 | 19 / 29 |
| DentalLife cron jobs | 4 | 4 |
| Direct npm production / development dependencies | 35 / 16 | 35 / 16 |

1. Idle dispatch and per-success telemetry were the largest avoidable sustained workload. The change removes HTTP execution and duplicate application writes from those paths while keeping failure evidence and retry timing.
2. Database-only proxies were the next candidate. Existing hosted adapters remain available for cutover, while the authenticated RPCs are the primary application paths. This increases catalog routine count during compatibility. The public and internal wrappers share mutation bodies where older callers still exist.
3. The dashboard request fan-out and eager workspace dependencies were the largest measured frontend costs. The overview uses one bounded response and the authenticated workspace chunk loads when needed.
4. Two telemetry indexes had no workflow dependency after the switch to warning/error rows and native delivery correlation. The useful time index remains. The two patient-directory indexes are backed by measured query plans and increase data-write cost.
5. Clinical revisions, authorization state, file queues, invitation reservations, constraints and concurrency safeguards remain required for the recorded workflows. Dependency imports remain in use. The schema object inventory grew because of compatibility and bounded RPCs, so the 50–70% architectural reduction was not achieved.

## Verification and release

The 662-check baseline grew to 715 checks. The 43 Deno, 227 Vitest, 270 pgTAP, 87 administrative concurrency, 20 Auth compatibility, 19 scheduling concurrency, 32 Storage integration and 17 browser checks cover the current contracts. Replaced Edge-specific assertions now run against the Data API or SQL. The signed-in mobile visual comparison waits for the populated patient directory, and the rejection race waits on the new RPC while retaining the same lock assertion.

Forward replay from Phase 9.4 preserved row counts and fingerprints across the 11 public tables and the internal clinical audit relation. Fresh replay, generated type comparison, and the isolated Storage flow also passed. The routine authorization checks preserve current Auth bans, role changes, revision checks, lease fencing and administrative serialization.

Implementation commit `4b6dc6c902403d687e2f7c1fa2a091f065dc6097` is in [draft PR #8](https://github.com/SH1SHANK/DentalLife-Clinic-Management-System/pull/8). Initial CI exposed a Storage fixture teardown that attempted a direct SQL delete and rolled back, leaving three synthetic patients. The Storage suite now removes fixture objects through the Storage API and fails on teardown errors. With the same 12 patient rows, text rendering and the search field width still differ between macOS and the CI runner. Both use a loaded-directory snapshot with the original comparison tolerance. The final commit and its checks are on the [draft PR](https://github.com/SH1SHANK/DentalLife-Clinic-Management-System/pull/8/checks).

Billing-cycle egress, Edge and platform log savings require production traffic after an approved rollout. No Phase 10 code or schema was deployed, and the pull request is unmerged.

---

## Phase 10.1 — Radical Architectural Simplification

### 1. Aggressive Complexity Audit & Removal Decisions

| Layer | Item | Classification | Phase 10.1 Action |
| --- | --- | --- | --- |
| Edge Function | `submit-access-request` | Redundant | **Removed**; replaced with database-native `public.submit_clinic_access_request(text, text, text)` (`anon`/`authenticated`), preserving validation, 20/5-min global rate limit, 15-min per-email cooldown, and duplicate-account privacy. |
| Edge Function | `manage-staff` (status/role actions) | Overengineered for status/role | **Cut over** `manageStaffMember` in `src/features/team/api/team.ts` to authenticated `public.change_clinic_staff(uuid, text)`; retained `manage-staff` solely for Auth Admin `create_staff` (`inviteUserByEmail`). |
| Edge Function | `approve-access-request`, `manage-staff` (`create_staff`), `google-calendar-*` (4), `patient-file-cleanup`, `patient-file-reconciliation` | Essential (8 total) | **Retained**; each requires Auth Admin APIs, Google OAuth/token crypto/HTTP I/O, or Storage API object operations. |
| Database RPCs | 9 obsolete/dead routines (`complete_google_calendar_sync_job` 9-arg, `reschedule_google_calendar_sync_job` 4-arg, `fail_google_calendar_sync_job` 5-arg, `list_clinic_directory`, `get_audit_logs`, `effective_age_years`, `has_clinic_member_email`, `list_expired_patient_file_reservations`, `get_operational_diagnostics(uuid)`) | Obsolete / Redundant | **Dropped** in `20261210220000_phase_10_1_radical_simplification.sql` after inlining `get_operational_diagnostics()`. |
| Database Schema | `internal.patient_file_reconciliation_state` (`cursor_text`, `cursor_offset`) | Unused columns | **Dropped** unused columns (`214 -> 212` total columns). |
| npm Dependencies | `date-fns`, `motion`, `@tailwindcss/vite` (prod) | Redundant / Misplaced | **Removed** `date-fns` (replaced by native `Date` + cached `Intl.DateTimeFormat` in `src/shared/lib/date.ts`) and `motion` (replaced by CSS transitions and Radix `data-[state]` animations); moved `@tailwindcss/vite` to `devDependencies`. |
| Entry Bundle | `<Toaster />` (`sonner`) in `src/app/App.tsx` | Eager non-critical | **Lazy-loaded** via `React.lazy` + `Suspense`. |

### 2. Compatibility Retirement Plan

Retained temporarily for legacy E2E/concurrency harness compatibility (eligible for removal once those harnesses cut over exclusively to the authenticated RPCs):
- `public.admin_change_staff(uuid, uuid, text)` -> shares `internal.change_clinic_staff` with `public.change_clinic_staff`; retire after `test-administrative-concurrency.sh` and `auth-and-clinic.spec.ts` target `change_clinic_staff`.
- `public.admin_reject_access_request(uuid, uuid, text)` -> retire after `auth-and-clinic.spec.ts` and `test-administrative-concurrency.sh` target `reject_clinic_access_request`.
- `public.complete_account_setup_tx` / `public.retry_patient_file_deletion(uuid, uuid)` -> retire once concurrency tests target `complete_my_account_setup` and `retry_failed_patient_file_deletion` directly.

### 3. Before-and-After Complexity & Bundle Metrics

| Metric | Phase 9.4 Baseline | Phase 10 | Phase 10.1 | Net Change vs Baseline |
| --- | ---: | ---: | ---: | ---: |
| Edge Functions | 16 | 9 | **8** | **-50.0%** |
| Production source files (`src` + `supabase/functions`, excl. generated types) | 173 | 166 | **162** | **-6.4%** |
| Physical lines in production source files | 21,195 | 20,768 | **20,094** | **-5.2%** |
| Direct npm production / dev dependencies | 35 / 16 | 35 / 16 | **32 / 17** | **-3 prod deps** |
| Entry JavaScript (raw / gzip) | 1,303,280 B / 385,379 B | 565,765 B / 172,970 B | **564,411 B / 172,539 B** | **-56.7% / -55.2%** |
| Calendar `date-*.js` chunk (raw / gzip) | 160.00 kB / 56.67 kB | 160.00 kB / 56.67 kB | **43.78 kB / 14.32 kB** | **-72.6% / -74.7%** |
| Public / internal database routines | 57 / 29 (86) | 65 / 34 (99) | **58 / 35 (93)** | **-6 routines vs Phase 10** |
| Public + internal columns | 214 | 214 | **212** | **-2 columns** |

### 4. Additional Measured Performance & Telemetry Evidence (Local Stack)

Measured over 20 warm iterations on the canonically seeded local PostgreSQL stack (distinct from projected production savings):
- `search_active_patients`: **p50 = 0.066 ms**, **p95 = 0.099 ms**
- `get_dashboard_snapshot`: **p50 = 0.551 ms**, **p95 = 0.931 ms**
- `get_team_directory`: **p50 = 0.050 ms**, **p95 = 0.137 ms**
- `get_operational_diagnostics`: **p50 = 0.117 ms**, **p95 = 0.334 ms**
- `internal.worker_telemetry` total relation size after regression: **49,152 bytes** (48 KB), bounded by 48-hour retention.

### 5. Phase 10.1 Verification Inventory (726/726 Passed)

| Suite | Checks | Notes |
| --- | ---: | --- |
| Vitest | 227 | Includes updated `submit_clinic_access_request` RPC unit & UI tests |
| Deno | 42 | All 8 Edge Functions + `_shared` typechecked and tested |
| pgTAP | 282 | 13 files, including 13 new checks in `17_phase_10_1_simplification.sql` |
| Administrative concurrency | 87 | Includes Phase 9.3 retry concurrency |
| Auth ban compatibility | 20 | Auth service + `banned_until` parity |
| Scheduling concurrency | 19 | Exclusion constraints + atomic completion |
| Patient-file worker & Storage integration | 32 | Real local Storage + `pg_cron` -> `pg_net` correlation |
| Playwright E2E | 17 | Full browser & visual regression |
| **Total** | **726** | All local static, arch, build, and `db:types:check` checks passed |

---

## Phase 10.2 — Final Acceptance Gate and Phase 11 Transition

Migration `20261210230000_phase_10_2_acceptance_hardening.sql`. No Phase 10.1
optimization target was pursued further; this section closes the acceptance
gate only. Nothing was deployed or merged; hosted functions were not touched.

### 1. Security verification — `submit_clinic_access_request`

| Guarantee | Verdict before 10.2 | After 10.2 |
| --- | --- | --- |
| Atomic rate limiting | **Fail.** Count-then-insert raced: concurrent anonymous calls could all observe `< 20` and insert past the cap. The retired Edge Function had the same race. | `pg_advisory_xact_lock` serializes count+insert per transaction. Proven by `scripts/test-access-request-rate-limit.sh`: at 19/20, 10 concurrent submissions admit exactly 1, rate-limit 9, total stays 20 (6/6 checks). |
| Global-quota exhaustion | **Residual by design.** The cap is global (no per-caller identity exists for `anon` PostgREST calls), so a distinct-email flood can keep legitimate sign-ups rate-limited. No authz impact; sign-up availability only. | Unchanged, documented. PostgREST exposes no trustworthy client IP to SQL; the durable fix (Edge ingress with IP limiting / bot challenge) is recorded as a Phase 11 entry item. Same-email floods are suppressed by the pending + 15-minute rules. |
| Duplicate-account privacy | Pass. Existing member, pending, recent, and unique-violation paths all return the identical generic `ok` confirmation; `rate_limited` is returned regardless of email, so saturation leaks nothing per-email. Residual: minor timing differences between probe paths. | Unchanged (verified by pgTAP 17/18). |
| Input size / normalization | Partial. Length checks ran after `btrim`/`lower`/regex over unbounded text. | Raw-size guards (name ≤1000, email ≤254, designation ≤1000) run before normalization; control characters in names rejected; email normalized `lower(btrim(...))` and shape-checked; designation truncated to 100 as before. pgTAP 18 covers each guard. |
| Anonymous privilege boundary | Pass. `EXECUTE` to `anon`/`authenticated` only; `security definer`, `search_path=''`, no dynamic SQL, writes only fixed `access_requests` columns, returns no other data. | Unchanged. |
| Unbounded growth | Bounded rate, unbounded retention. Inserts now atomically capped at 20/5 min (≤5,760 rows/day, a few MB/day worst case); rejected/duplicate calls insert nothing. Rows are never pruned (team directory displays at most the newest 200). | Retention of terminal rows remains an operator decision; recommended as a Phase 11 follow-up, not applied silently here. |
| Abuse-driven DB compute | Weak. The global count predicate had no usable index (`(status, requested_at)` cannot serve a status-free range), so every anonymous call risked a sequential scan of a growing table. | Added `access_requests_requested_recent_idx (requested_at desc)` and `access_requests_email_recent_idx (lower(email), requested_at desc)`. Per-call work is now bounded index probes after cheap validation; only valid-shaped calls contend on the advisory lock. |

**Authenticated administrative RPCs.** Each derives the actor from
`auth.uid()` (never a caller-supplied id), rejects a null actor, and shares
the internal transaction that locks the clinic row plus actor/target rows
`FOR UPDATE` in id order and rechecks active membership, role, Auth
deletion, and current ban state under lock before writing, with audit
attribution to the JWT actor in the same transaction:
`change_clinic_staff`, `reject_clinic_access_request`,
`retry_failed_patient_file_deletion`, `complete_my_account_setup`.
`get_operational_diagnostics()` performs the same checks read-only.
`retry_google_calendar_sync` retains its service-role bypass for the
worker-era caller and lock-checks membership for authenticated callers.
Read RPCs (`get_google_calendar_status`, `get_team_directory`,
`get_dashboard_snapshot`, `search_active_patients`) each recheck membership
plus deletion/ban. pgTAP 18 adds null-actor and banned-actor cases for
`change_clinic_staff`, `reject_clinic_access_request`, and
`complete_my_account_setup`.

### 2. Production compatibility matrix

Hosted baseline (Phase 9.4): 16 Edge Functions, migrations through
`20261210180000`. Phase 10.1 dropped routines were audited against both the
hosted (main-branch) and current callers:

| Dropped in 10.1 | Hosted caller | Verdict |
| --- | --- | --- |
| `complete/reschedule/fail_google_calendar_sync_job` old overloads | `google-calendar-worker` (retained) | **Safe.** Main and current `calendar-sync.ts` call the retained overloads with identical named arguments. |
| `list_clinic_directory()` | none (service variant used) | Safe. |
| `get_audit_logs`, `effective_age_years`, `list_expired_patient_file_reservations` (non-paginated) | none in `src` or functions (paginated variant retained) | Safe. |
| `has_clinic_member_email(text)` | `submit-access-request` | **Would degrade** (hosted handler ignores the RPC error and falls through to insert, creating spurious member requests). **Restored** in 10.2 as a `service_role` wrapper. Retire with the hosted entrypoint. |
| `get_operational_diagnostics(uuid)` | `operational-diagnostics` | **Would break** (RPC 404). **Restored** in 10.2: asserts `service_role`, then delegates transaction-locally to the no-argument implementation. Retire with the hosted entrypoint. |
| `save_patient_file_reconciliation_state` 6-arg; `get_...` 5-column shape; columns `cursor_text/cursor_offset` | `patient-file-reconciliation` | **Would break** (hosted worker throws on RPC error; daily run fails). **Restored** in 10.2 as one unified 6-arg signature (PostgREST cannot resolve a defaulted 6-arg overload beside its 4-arg prefix — PGRST203, caught by the Storage suite): current and hosted callers share it, text/offset parameters accepted and ignored (hosted caller never sets them); getter returns the superset shape with constant `null`/`0`. Retire the extra parameters when the worker is redeployed. |

Retained compatibility wrappers and their production (not test) reasons:
`admin_change_staff` (hosted `manage-staff` status path; the current edge
still calls it), `admin_reject_access_request` (hosted
`reject-access-request`), `complete_account_setup_tx` (hosted
`complete-account-setup`), `retry_patient_file_deletion(uuid,uuid)` (hosted
`patient-file-retry-deletion`). All assert `service_role` and delegate to the
same internal transactions as the authenticated RPCs. Tests no longer depend
on them as their primary contract (see §3).

Retired Edge entrypoints (repo-removed in Phase 10): `google-calendar-status`,
`google-calendar-retry`, `complete-account-setup`, `list-access-requests`,
`reject-access-request`, `patient-file-retry-deletion`,
`operational-diagnostics`, `submit-access-request`. The eight retained
entrypoints keep their hosted deployments until redeployed from this branch.

**Safe deployment sequence** (requires explicit approval; not performed):
1. Apply migrations `20261210190000` … `20261210230000` in order. With the
   10.2 wrappers, every Phase 9.4 hosted function keeps working unchanged
   against the migrated schema, and all new RPCs exist.
2. Deploy the new frontend. New tabs use the RPCs; old tabs keep working
   through the hosted Edge Functions.
3. Redeploy the eight retained Edge Functions (`scripts/deploy-edge-functions.sh`).
4. Smoke-verify: worker `pg_net` deliveries, diagnostics RPC, sign-up
   submission, calendar sync, team mutations.
5. Separate approval: delete the eight retired hosted entrypoints, then drop
   the restored/compatibility wrappers above; remove the `manage-staff`
   status path and `admin_change_staff` in a later change.
**Recovery:** redeploy the previous frontend/edge bundles; the schema
changes are additive (wrappers/indexes) or shape-compatible, and both old
and new writers share the same tables. Forward-fix rather than down-migrate.

### 3. Final cleanup

- **Tests migrated to current contracts** (equivalent coverage, verified
  locally): pgTAP 06 (`change_clinic_staff`, `reject_clinic_access_request`,
  `complete_my_account_setup`), pgTAP 08/09
  (`retry_failed_patient_file_deletion`, incl. PT404/PT403 semantics),
  `test-administrative-concurrency.sh` (87/87 on authenticated calls),
  `test-auth-ban-compatibility.sh` (20/20), E2E race harness
  (holder + contender on `change_clinic_staff`/`reject_clinic_access_request`).
  Service wrappers retain only privilege-boundary assertions (pgTAP 07/08).
- **date-fns / Motion:** Motion is absent from dependencies and imports.
  `react-day-picker` (and with it the last transitive `date-fns`) is removed:
  `src/shared/ui/primitives/calendar.tsx` is now a native single-month
  calendar (native buttons, controlled `selected`/`month`, Monday-first option,
  appointment-dot modifier), covered by `tests/component/calendar.test.tsx`.
  `grep date-fns package.json package-lock.json` is empty. Existing Radix
  primitives and native CSS animation (`tw-animate-css`) are preserved.
- **Native date helpers:** `src/shared/lib/date.test.ts` gained leap-year
  (2024-02-29 clamp both directions), month-boundary (Jan 31 → Feb 28/29,
  year rollover), week-start, interval, and date-key cases. One real defect
  was found and fixed: `formatMinutes12h` did not wrap past 24h (1500 min
  rendered "1:00 PM"); it now wraps modulo 1440.
- **Lazy Sonner:** sonner's store replays toasts emitted before the Toaster
  subscribes, so startup/authentication errors raised while the lazy chunk
  loads are not lost. Covered by `tests/integration/toaster-startup.test.tsx`
  (notify before mount, assert after mount).

### 4. Phase 11 entry benchmarks (recorded, not pursued here)

Entry chunk remains 564,150 B raw / 174,310 B gzip — above the 500 kB
uncompressed warning threshold. Deferred to Phase 11: React render counts
(devtools/profiling on Calendar and Dashboard), cold-start timing on
throttled mobile CPU/network, LCP/CLS/INP via Lighthouse field-style runs,
animation frame costs (CSS/Radix transitions under motion-safe settings),
initial-bundle composition (entry 564 kB: investigate `dialog`/`patients`
chunks and further route-level splitting), and mobile memory (heap plus
process RSS on a mid-range Android device). Also deferred: per-caller
sign-up abuse controls (IP-based limiting / bot challenge) and terminal
`access_requests` retention, per §1.

### 5. Verification (Phase 10.2 local runs)

Fresh local stack (`supabase db reset`): pgTAP **301/301** (14 files, incl.
20 new checks in `18_phase_10_2_acceptance_hardening.sql`; pgTAP 08 plan
104→103 where three wrapper-shape assertions became two contract assertions);
administrative concurrency **87/87**, auth-ban **20/20**, scheduling
**19/19**, access-request rate-limit **6/6** (new suite), patient-file
workers/Storage **32/32**, Vitest **245/245**, Deno **42/42**, Playwright
**17/17** — **769 checks** against the 726-check Phase 10.1 inventory, with
equivalent coverage moved to current contracts. Generated types regenerated
and `db:types:check` clean; lint shows only pre-existing warnings.
