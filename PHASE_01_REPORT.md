# Phase 1 Report — Engineering Foundation & Migration Reconciliation

## 1. Findings Addressed & Implementation Decisions

| Finding | Summary | Resolution |
| --- | --- | --- |
| **A-01** | Local migration filenames (`20261209130000`–`20261209210000`) did not match applied remote versions (`20261209112429`–`20261209113624`). | Verified exact SQL statement parity (comment/whitespace-normalized MD5) against `supabase_migrations.schema_migrations` on project `ivuxbezewdyteqzeizvx`, then renamed the 9 local files via `git mv` to match the applied production timestamps without modifying production history or SQL contents. |
| **A-02** | TypeScript `strict` was disabled in `tsconfig.app.json` and `tsconfig.node.json`, and `tests/*.test.ts` were not type-checked. | Enabled `"strict": true` in a shared `tsconfig.base.json` inherited by `tsconfig.app.json`, `tsconfig.node.json`, and a new `tsconfig.test.json` covering `tests/**/*.ts`. |
| **A-05** | CI pinned Supabase CLI `2.75.0` vs deploy script `3.5.0`, used floating Node `22` / Deno `v2.x`, lacked an `npm test` script, and did not type-check tests. | Standardized on Node `26.14.0`, Deno `2.9.8`, and Supabase CLI `3.5.0` across local version files, `package.json`, `.github/workflows/ci.yml`, and `scripts/deploy-edge-functions.sh`. Added `typecheck`, `test`, `db:types`, and `db:types:check` scripts, least-privilege `permissions: { contents: read }`, and Deno/npm caching in CI. |
| **A-10** | Generated types in `src/types/database.ts` had no regeneration script or CI drift check. | Added `npm run db:types` (`supabase gen types --lang=typescript > src/types/database.ts`) and `npm run db:types:check` (`diff -u`), regenerated `src/types/database.ts` from the local database, and added `npm run db:types:check` to the CI `database` job (no production credentials required). |
| **A-11** | `supabase/config.jsonc` set `auth.site_url` and `auth.additional_redirect_urls` to `127.0.0.1:3000` instead of the Vite dev origin `http://localhost:5173`. | Updated `supabase/config.jsonc` `auth.site_url` to `http://localhost:5173` and `auth.additional_redirect_urls` to `["http://localhost:5173/**", "http://127.0.0.1:5173/**"]`. |
| **A-13** | Unpinned runtime/toolchain matrix and missing `engines` in `package.json`. | Added `.node-version`, `.nvmrc`, `.tool-versions`, and `package.json` `engines` (`node >=26.14.0 <27`, `npm >=11.21.3 <12`). |
| **A-17** | Duplicate `@/*` path alias in both `tsconfig.json` and `tsconfig.app.json`. | Consolidated shared compiler options into `tsconfig.base.json`, removed `compilerOptions.paths` from root `tsconfig.json`, and kept `@/*` only in `tsconfig.app.json`. |

## 2. Migration Reconciliation Mapping & Verification Evidence

All 17 migrations on linked project `ivuxbezewdyteqzeizvx` (`DentalLife Clinic Management System`) were inspected read-only via `supabase migration list --linked` and `supabase_migrations.schema_migrations`.

- **First 8 migrations (`20261206231500`–`20261209105018`)**: Already matched in both version and name.
- **Reconciled 9 migrations** (verified by normalized SQL MD5 parity before `git mv`):

| Previous Local Version | Reconciled Version (Applied) | Migration Name | Normalized SQL MD5 |
| --- | --- | --- | --- |
| `20261209130000` | `20261209112429` | `internal_schema_and_privilege_hardening` | `742c70c61d0a1b79aa211d0cb1a093c9` |
| `20261209140000` | `20261209112549` | `rbac_identity_and_super_admin` | `6d82a17acd13e6fadd549edea65771b9` |
| `20261209150000` | `20261209112618` | `clinical_data_integrity_and_audit` | `4cdfff244d03f57baa1426f761aec34a` |
| `20261209160000` | `20261209112640` | `storage_and_patient_files_lifecycle` | `02aea59ba0bf56a400d0065cf805fb77` |
| `20261209170000` | `20261209112826` | `internal_google_calendar_sync_and_indexes` | `3fd979b9a39bbffb49c25bf1ef50574c` |
| `20261209180000` | `20261209112901` | `revoke_table_level_insert_update_for_column_grants` | `a7aa3b03439a3dc7467afa3859740ec3` |
| `20261209190000` | `20261209113421` | `fix_archived_by_and_treatment_sessions` | `364d20783cfe54b05284702c376487c6` |
| `20261209200000` | `20261209113503` | `fix_bootstrap_super_admin_columns` | `2beb4a57755818a82b7dfe637a456313` |
| `20261209210000` | `20261209113624` | `fix_guc_boolean_coalesce` | `9502bb0b5f1db9b546a70b01b6231ade` |

**Post-reconciliation verification**:
- `supabase migration list --linked`: 17/17 local and remote versions match with zero pending or unapplied migrations.
- `supabase stop && supabase start`: Local stack starts cleanly with `supabase/config.jsonc` on CLI `3.5.0`.
- `supabase db reset`: All 17 migrations + `supabase/seed.sql` replay cleanly from scratch.

## 3. Final Toolchain Versions

| Tool | Pinned Version | Where Configured |
| --- | --- | --- |
| Node.js | `26.14.0` | `.node-version`, `.nvmrc`, `.tool-versions`, `package.json` (`engines.node: ">=26.14.0 <27"`), `.github/workflows/ci.yml` |
| npm | `>=11.21.3 <12` (local `11.21.3`) | `package.json` (`engines.npm`) |
| Deno | `2.9.8` | `.tool-versions`, `.github/workflows/ci.yml` |
| Supabase CLI | `3.5.0` | `.github/workflows/ci.yml`, `scripts/deploy-edge-functions.sh` |
| TypeScript | `~7.0.2` (`7.0.2`) | `package.json` |

## 4. Strict-Mode Corrections

- Consolidated `tsconfig.base.json` (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `erasableSyntaxOnly: true`, `noFallthroughCasesInSwitch: true`) across `tsconfig.app.json`, `tsconfig.node.json`, and `tsconfig.test.json`.
- Removed duplicate `compilerOptions.paths` from `tsconfig.json`.
- Added `vite/client` alongside `node` in `tsconfig.test.json` `types` so `tests/*.test.ts` type-check `src/lib/supabase.ts` cleanly.
- Updated `src/lib/supabase.ts` to narrow `import.meta.env?.VITE_SUPABASE_URL` and `import.meta.env?.VITE_SUPABASE_ANON_KEY` with `typeof ... === "string"` and guard `createClient` on `supabaseUrl && supabaseAnonKey`, eliminating the `as string | undefined` assertions and `supabaseUrl!` / `supabaseAnonKey!` non-null assertions.

## 5. Test and CI Verification Results

All checks were executed locally after the final edit:

- `npm run lint`: **PASS** (0 errors, 31 existing warnings across 87 files).
- `npm run typecheck` (`tsc -b`): **PASS** (0 errors across `src/`, `vite.config.ts`, and `tests/*.test.ts`).
- `npm run build` (`tsc -b && vite build`): **PASS** (built in 226ms).
- `npm test` (`node --test tests/*.test.ts`): **PASS** (20/20 passed).
- `deno check _shared/*.ts && deno task test` (in `supabase/functions`): **PASS** (26/26 passed).
- `supabase db reset`: **PASS** (17 migrations + `supabase/seed.sql` applied cleanly).
- `supabase test db`: **PASS** (38/38 pgTAP assertions passed).
- `npm run db:types:check`: **PASS** (0 diff against regenerated `src/types/database.ts`).

## 6. Changed Files, Unresolved Blockers & Remaining Risks

### Changed Files
- Reconciled migrations: 9 files renamed via `git mv` under `supabase/migrations/` (`20261209112429_*`–`20261209113624_*`).
- Toolchain & scripts: `.node-version`, `.nvmrc`, `.tool-versions`, `package.json`.
- TypeScript config & strictness: `tsconfig.base.json`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `tsconfig.test.json`, `src/lib/supabase.ts`.
- Database types & local auth config: `src/types/database.ts`, `supabase/config.jsonc`.
- CI & docs: `.github/workflows/ci.yml`, `README.md`, `docs/DATABASE.md`, `PHASE_01_REPORT.md`.

### Unresolved Blockers & Remaining Risks
- **Unresolved blockers**: None.
- **Remaining risks**:
  - `supabase/functions/deno.lock` and root `deno.lock` both exist (A-12, deferred to repo hygiene); Edge Function tasks run inside `supabase/functions/` so root `deno.lock` is unused.
  - CI workflow changes (`.github/workflows/ci.yml`) will execute on GitHub Actions upon push/PR; all three job suites (`frontend`, `edge-functions`, `database`) were verified locally with matching pinned versions.
  - Component/UI and E2E test coverage remains out of scope for Phase 1 (A-18).
