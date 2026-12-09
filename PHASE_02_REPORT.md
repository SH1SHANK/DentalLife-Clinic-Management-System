# Phase 2 Report — Repository Hygiene & Cleanup

## 1. Phase 1 Verification Gaps Closed

- **Effective strict-mode configuration**: Verified via `npx tsc -p tsconfig.{app,node,test}.json --showConfig` that `"strict": true` is active across all three TypeScript projects (`src/`, `vite.config.ts`, `tests/**/*.ts`).
- **Safe local database type generation**: Updated `npm run db:types` in `package.json` to write to `src/types/database.ts.tmp` and atomically `mv` on success so failed runs cannot truncate `src/types/database.ts`.
- **Lockfile consistency**: Removed the stale root `deno.lock` (which referenced unpinned `jsr:@supabase/supabase-js@2`), leaving `supabase/functions/deno.lock` as the single Deno lockfile, and updated `package-lock.json` via `npm uninstall`.
- **GitHub Actions status**: Confirmed `gh run list` on `origin/main` (`48294163898` passed on `9c3721f`); Phase 1 and Phase 2 workflow updates remain local on `main` pending push/review.

## 2. Removed Files & Dependencies

### Removed npm Dependencies (`npm uninstall`)
| Package | Reason |
| --- | --- |
| `@fontsource-variable/geist` | Unused font package; `src/index.css` imports `@fontsource-variable/outfit` and `@fontsource-variable/manrope` only. |
| `next-themes` | Zero imports in `src/`. |
| `cn` | Zero imports in `src/`; local `src/lib/utils.ts` provides `cn()`. |
| `shadcn` | Obsolete generator CLI (`devDependency`); UI primitives are local in `src/components/ui/`. |

### Removed Files & Directories
| Path | Reason |
| --- | --- |
| `src/App.css` | Unused Vite starter stylesheet (zero imports). |
| `src/assets/{hero.png,react.svg,vite.svg}` | Unused Vite starter template assets (zero references). |
| `src/hooks/use-mobile.ts` (and `src/hooks/`) | Unused hook (zero consumers). |
| `src/data/`, `supabase/snippets/` | Empty unused directories. |
| `public/icons.svg` | Unused Vite template SVG sprite. |
| `components.json` | Obsolete shadcn/Obsidian generator configuration. |
| `.agents/` (31 files), `skills-lock.json` | Vendored `shadcn` / `ui-sdk` skill files and lockfile no longer used. |
| `.impeccable/` | Ephemeral design-audit/screenshot scratch directory (`DESIGN.md` is authoritative). |
| `deno.lock` (repo root) | Redundant stale lockfile duplicating `supabase/functions/deno.lock`. |
| `supabase/seed.sql` | Redundant 2-patient seed superseded by `supabase/seed/mock-data.sql`. |

### Updated Tooling & Ignore Rules
- `.mcp.json`: Removed obsolete `shadcn` MCP entry; retained active `supabase` MCP server.
- `.gitignore`: Added `supabase/.branches/`, `.impeccable/`, and `*.tmp`.

## 3. Retained Legacy-Looking Artifacts & Active Consumers

| Artifact | Active Consumer / Reason Retained |
| --- | --- |
| `.obsidian-dashboard-shell*` classes & CSS custom properties in `src/components/block/dashboard-shell.css` and `dashboard-shell.tsx` | Active application shell, sidebar, drawer, menus, buttons, and dark-mode tokens used by all pages (preserved until Phase 4). |
| `@radix-ui/*`, `cmdk`, `lucide-react`, `motion`, `sonner`, `class-variance-authority`, `clsx`, `tailwind-merge`, `tw-animate-css` | Actively imported by `src/components/ui/*`, `src/components/block/dashboard-shell.tsx`, and `src/index.css`. |
| `public/brand-assets/{logo.webp,wordmark.webp,wordmark-no-bg.webp}` | Brand media kept alongside `logo-no-bg.webp` in the normalized `public/brand-assets/` directory. |
| `ARCHITECTURE_AUDIT.md`, `PHASE_01_REPORT.md`, `PRODUCT.md`, `DESIGN.md`, `AGENTS.md` | Authoritative audit, phase baseline, product, design, and agent instructions. |

## 4. Before/After Repository Metrics

| Metric | Before (Audit Baseline) | After Phase 2 |
| --- | --- | --- |
| Tracked files | 192 | 153 |
| `src/` files | 63 | 58 |
| `npm` installed packages (`package-lock.json`) | +216 removed | −216 packages |
| `oxlint` warnings | 31 | 29 (0 errors) |
| Deno lockfiles | 2 | 1 (`supabase/functions/deno.lock`) |
| Seed systems | 2 | 1 (`supabase/seed/mock-data.sql`) |

## 5. Asset & Seed Changes

- **Assets (A-16)**: Replaced `public/brand assets/` with `public/brand-assets/`, renamed `wordmark_without_bg.webp` → `wordmark-no-bg.webp`, and updated all 6 `/brand%20assets/logo-no-bg.webp` references across `AccessStatusScreen.tsx`, `LoginCard.tsx`, `ShellLayout.tsx`, `CreateAccountPage.tsx`, and `PatientFormPage.tsx` to `/brand-assets/logo-no-bg.webp`. Verified `dist/brand-assets/` in production `vite build`.
- **Database Seed (A-15)**: Configured `supabase/config.jsonc` `db.seed.sql_paths` to `["./seed/mock-data.sql"]`, removed `supabase/seed.sql`, and updated `README.md` and `docs/MOCK_DATA.md`.
- **pgTAP Alignment**: Updated `supabase/tests/00_schema_and_rls.sql` to use non-colliding appointment test date `2099-01-15` (preventing overlap with `mock-data.sql` `now()`-relative slots) and scope the Super Admin `access_requests` assertion to `where email = 'pending@example.test'`.

## 6. Validation Results & Remaining Risks

All checks passed after the final edit:
- `npm run lint`: **PASS** (0 errors, 29 warnings across 83 files).
- `npm run typecheck`: **PASS** (0 errors).
- `npm run build`: **PASS** (`dist/brand-assets/*` emitted).
- `npm test`: **PASS** (20/20 passed).
- `deno check _shared/*.ts && deno task test` (`supabase/functions`): **PASS** (26/26 passed).
- `supabase db reset`: **PASS** (17 migrations + `supabase/seed/mock-data.sql` applied cleanly).
- `supabase test db`: **PASS** (38/38 pgTAP assertions passed).
- `npm run db:types:check`: **PASS** (0 diff).

**Remaining risks**:
- GitHub Actions has not yet run on the unpushed Phase 1–2 commits; all CI job commands passed locally with matching pinned versions.
- Legacy `.obsidian-dashboard-shell*` naming remains until Phase 4 shell decomposition.
