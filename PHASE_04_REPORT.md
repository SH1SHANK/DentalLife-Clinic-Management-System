# Phase 4 Report — Design System Consolidation & Shell Decomposition

## 1. Prerequisites & Baseline

- **Phase 3 CI Verification**: Pushed `7e18029` to `origin/main` (CI run `4830161` triggered).
- **Pre-extraction Behavioral Tests**: Added `tests/component/shell-interactions.test.tsx` (5 tests) covering sidebar collapse/expand + `localStorage` persistence, keyboard resizing (`ArrowRight`), mobile drawer open/Escape/focus restoration, `ConfirmDialog`, and `FilterMenu` before decomposing `dashboard-shell.tsx`.
- **Visual/Layout Baselines**: Extended `tests/e2e/auth-and-clinic.spec.ts` to verify desktop (`1440×900`) and mobile (`390×844`) viewports with zero horizontal overflow and working drawer toggle.

## 2. Before / After UI Architecture

**Before**:
- `src/components/ui/` (24 Radix/shadcn primitives, separate `Button`)
- `src/components/block/dashboard-shell.tsx` (1,610 lines, 29 exports) + `dashboard-shell.css` (112 lines) with `--obsidian-dashboard-shell-*` tokens

**After**:
- `src/shared/styles/shell.css` (107 lines) — application-owned `--shell-*` semantic tokens, `.app-shell`, `.app-shell-layer`, `.app-shell-scroll`, and `[data-resizing]`.
- `src/shared/ui/primitives/` (24 files) — canonical primitives including unified `Button`.
- `src/shared/ui/composites/` (6 files) — `ConfirmDialog`, `FilterMenu`, `HoverHighlightList`, `Menu*`, `Popover*`, and `index.ts`.
- `src/shared/ui/shell/` (6 files) — `shell-context.tsx` (178), `shell-sidebar.tsx` (412), `shell-drawer.tsx` (103), `shell-header.tsx` (173), `app-shell.tsx` (350), `index.ts` (8).
- `src/components/layout/ShellLayout.tsx` — preserved as the application-specific route/navigation adapter.

## 3. Component Consolidation & Migration Mapping

| Legacy Export | Canonical Location & Export | Notes |
| --- | --- | --- |
| `DashboardButton`, `dashboardButtonVariants` | `src/shared/ui/primitives/button.tsx` (`Button`, `buttonVariants`) | Unified with `primary`, `secondary`, `muted`, `danger` variants and `compact`, `md`, `compact-icon` sizes; `type="button"` default for non-submit buttons. |
| `DashboardMenu*` | `src/shared/ui/composites/menu.tsx` (`Menu*`) | Preserves `HoverHighlightList`, `ShellDarkContext`, and Motion blur/scale layer transitions. |
| `DashboardPopover*` | `src/shared/ui/composites/popover.tsx` (`Popover*`) | Preserves `ShellDarkContext` and Motion transitions. |
| `DashboardConfirmDialog` | `src/shared/ui/composites/confirm-dialog.tsx` (`ConfirmDialog`) | Preserves Radix AlertDialog semantics, `tone="danger"`, and reduced-motion support. |
| `DashboardFilterMenu` | `src/shared/ui/composites/filter-menu.tsx` (`FilterMenu`) | Uses canonical `Button` and `Menu*`. |
| `DashboardShell*` | `src/shared/ui/shell/` (`AppShell`, `ShellNavSection`, etc.) | Decomposed into frame, sidebar, drawer, header/tabs, and context modules. |

Removed `src/components/ui/` and `src/components/block/` (`dashboard-shell.tsx`, `dashboard-shell.css`).

## 4. Design Token & Legacy Cleanup

- Replaced all `--obsidian-dashboard-shell-*` CSS variables and `.obsidian-dashboard-shell*` classes in `src/shared/styles/shell.css`, `src/index.css`, `src/shared/ui/primitives/{dialog,select,sonner}.tsx`, and all consumer components/pages with `--shell-*` and `.app-shell*`.
- Preserved DentalLife clinical blue (`#2a77a3`, `#eff5f9` sidebar) and `.patient-form-scope` pink (`#a50058`, `#fff0f7`) overrides in `src/index.css`.
- Removed the stale `.impeccable/design-full.md` reference from `DESIGN.md`.
- Verified 0 occurrences of `obsidian` remain under `src/` and `tests/`.

## 5. Metrics & Verification Results

- **Shell decomposition**: 1,610-line monolith → 5 cohesive shell modules (8–412 lines each) + 5 composite modules (73–176 lines each).
- **Import graph**: 68 files, 250 edges, **0 circular dependencies**.
- **Checks (after final edit)**:
  - `npm run lint`: **PASS** (0 errors, 28 warnings — reduced from 29).
  - `npm run typecheck`: **PASS** (0 errors).
  - `npm run build`: **PASS**.
  - `npm run test:coverage`: **PASS** (13 files, 45/45 tests).
  - `npm run test:e2e`: **PASS** (1/1 Playwright test covering auth, seeded patients, `/team` block, `1440×900` desktop & `390×844` mobile layout).
  - `deno check _shared/*.ts && deno task test`: **PASS** (26/26).
  - `supabase test db && npm run db:types:check`: **PASS** (38/38 pgTAP, 0 type drift).

## 6. Remaining Risks & Exceptions

- `oxlint` reports 3 pre-existing `react(only-export-components)` warnings for `cva` variant helpers (`buttonVariants`, `badgeVariants`, `toggleVariants`) in `src/shared/ui/primitives/`; retained intentionally to keep variant helpers co-located with their primitives.
- Remote GitHub Actions run for Phase 4 commits will be verified after push.
