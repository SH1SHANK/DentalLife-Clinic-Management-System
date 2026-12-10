# Phase 11.0 — Product Experience Audit

Base revision: `04c4f1b` (merge of PR #8, Phase 10.2 `3210ed6`).
Branch: `codex/phase-11-product-experience`. No production deployment;
no visual redesign was started. Companion: `PHASE_11_IMPLEMENTATION_PLAN.md`.

## Method and evidence

- **Merge verification:** PR #8 merged with all CI jobs green; the merge
  revision passes `npm run verify` (245 Vitest, arch, typecheck, build) locally.
  The 769-check inventory was verified at `3210ed6` during Phase 10.2
  acceptance (same tree, merged unchanged).
- **Live inspection:** fresh local Supabase stack (canonical synthetic seed),
  built test bundle served locally, signed in as a synthetic admin created
  for the capture and removed afterwards. 34 screenshots (desktop 1440×900,
  tablet 834×1112, mobile 390×844) plus overlays, reduced-motion, and an
  offline reload are in `docs/phase-11/screenshots/` (`metrics.json` holds
  timings/storage observations). One physical-click anomaly was additionally
  probed with DOM clicks (see D9).
- **Design context:** `DESIGN.md` ("Evidence Journal" world), `PRODUCT.md`,
  the impeccable skill context (loaded from `.gemini/skills/impeccable`), and
  the new repository-local skills in `.agents/skills/` (`ux-motion`,
  `ui-principles`, `ui-principles-3`). Provenance note: the supplied
  `ux-motion` / `ui-principles` / `ui-principles-3` files were **not located
  on disk**; the local skills are faithful distillations of the impeccable
  references already installed (`animate.md`, `critique-rubric.md`,
  `audit.md`, `foundations.md`) preserving their concrete timings and review
  criteria. Swap in the originals verbatim if they are provided.
- Methodology limit: per-route timings in `metrics.json` include a fixed
  settle wait and warm caches; they are navigation smoke data, not cold-start
  or Core Web Vitals measurements (Phase 11.3 owns those).

## Baseline: architecture, dependencies, bundle

- Motion and date-fns confirmed absent from `package.json`, `package-lock.json`,
  and imports (Phase 10.2). Direct dependencies: **31 prod / 17 dev**.
  Animation is native CSS (`tw-animate-css`, Radix `data-[state]`, a global
  `prefers-reduced-motion` guard in `src/shared/styles/index.css:249`).
- Bundle (`npm run build` at base revision): entry `index-*.js` **564,158 B raw /
  172,425 B gzip** — still above the 500 kB warning and the new budget
  (ui-principles-3 #10). Largest satellites: `patients` 179.6 kB, `PatientFormPage`
  106.8 kB, `dialog` 79.6 kB, `date` 43.8 kB, `CalendarPage` 34.6 kB.
  Fonts are loaded **twice**: Google Fonts `<link>` in `index.html` *and*
  `@fontsource-variable/*` in CSS — redundant transfer and potential FOUT.
- Browser storage (live): `localStorage` holds only `sb-127-auth-token`
  (Supabase session, `persistSession`) plus sidebar width/collapsed prefs;
  `sessionStorage` empty; **service workers registered: 0**.

## UI primitive and route inventories

**Primitives** (`src/shared/ui/primitives/`, 24): alert, avatar, badge, button,
calendar (native since 10.2), card, checkbox, command, dialog, empty, field,
input, kbd, label, radio-group, select, separator, skeleton, sonner
(lazy-mounted), spinner, table, textarea, toggle, toggle-group.
**Composites** (`composites/`): ConfirmDialog, FilterMenu, HoverHighlightList,
Menu, Popover. **Shell** (`shell/`): AppShell, DesktopSidebar, MobileDrawer,
ShellHeader/Tabs, shell-context — navigation is sidebar ≥lg, drawer below.

**Routes** (`src/app/router.tsx`): `/create-account` (setup/recovery),
authenticated+capability-gated: `/` Overview, `/patients`, `/patients/new`,
`/patients/:id`, `/calendar`, `/profile`, `/team`, `/settings`; catch-all →
`/patients`. Auth surfaces: sign-in, forgot password, update password,
request access (mode-switched card, no deep route except `/request-access`
when signed out).

**Journey step counts (source-measured):** patient create/edit is one long
form (~20 fields across identity/contact/clinical sections, treatments,
files) with sticky Cancel/Save — the longest single task in the product;
appointment create is a 5-field dialog; access request is 3 fields;
team invite/approve/reject flows are dialog-driven; patient lookup has two
paths (list search + Ctrl/Cmd+K palette, `/` focuses search).

## Defect register

Severity: **P1** blocks a task or loses work/trust · **P2** degrades a core
workflow · **P3** polish/edge. Principle references are to the local skills
(`ux-motion` UM, `ui-principles` UP, `ui-principles-3` UP3).

| ID | Sev | Location | Finding | User impact | Principle | Correction | Verification |
| --- | --- | --- | --- | --- | --- | --- | --- |
| D1 | P1 | App shell (absence) | Offline reload renders a **blank page** (`offline-reload-desktop.png`, empty body text). No service worker; the SPA shell itself is uncached. | Any connectivity loss = dead app, no explanation, lost context. | UP3 #14, UP #1 | App-shell SW cache + honest offline screen (11.2). No clinical data cached, no mutation queue. | Offline reload screenshot + Playwright offline test; `caches` keys inspected. |
| D2 | P1 | `index.html`, `public/favicons/site.webmanifest` | Manifest is **not linked** from `index.html`, icon `src`s point at root (`/android-chrome-192x192.png`) while files live under `/favicons/`, and `theme_color` is stale `#FFD84D` (matches neither plum brand panel nor blue primary). | App is not installable; even if linked, icons 404. | UP3 #15 | Link manifest, fix icon paths (or move files), set theme/background to brand plum, add apple-touch meta (11.1). | Lighthouse installability + manifest fetch 200s; screenshot installed app. |
| D3 | P2 | Overview, mobile (`dashboard-mobile.png`) | Today's Schedule table clips the STATUS column offscreen; stat grid wraps raggedly (Registered orphaned full-width). | Status — the key result — invisible without horizontal scroll. | UP3 #1/#4, UP #8 | Responsive card rows <sm; stat figures reflow as ranked figures, not cards (11.1). | Mobile screenshot diff; no horizontal overflow at 360 px. |
| D4 | P2 | Team & Access, mobile (`team-mobile.png`) | Directory table clips Email; stat pairs wrap unevenly. | Admin cannot verify who a row is on mobile. | UP3 #1, UP #6 | Stacked directory rows on mobile (name, email, role/status chips) (11.1). | Mobile screenshot; long-email fixture. |
| D5 | P3 | Profile, mobile (`profile-mobile.png`) | Account email overflows the card edge. | Clipped identity text. | UP3 #4 | `break-all`/truncate with title (11.1). | Long-email fixture screenshot. |
| D6 | P3 | Patients, mobile (`patients-mobile.png`) | Search placeholder clipped ("Search name, phone, (") and `/` kbd hint crowded by the truncated text. | Search affordance unreadable at 360 px. | UP #14, UP3 #4 | Shorter mobile placeholder; hide kbd hint on coarse pointers (11.1). | Mobile screenshot. |
| D7 | P3 | Sidebar footer (all widths) | Signed-in email truncated mid-string with no accessible full text. | User cannot confirm which account is active. | UP #1 | Show name primary, email secondary truncated with `title`/tooltip (11.1). | Screenshot + a11y name check. |
| D8 | P2 | Bundle/fonts (see Baseline) | Entry 564 kB raw > 500 kB budget; fonts loaded from Google *and* fontsource. | Cold start on clinic Wi-Fi / mobile data pays twice for fonts. | UP3 #10/#11 | Drop one font source, code-split the entry (dialog/patients chunks), budget gate in CI (11.3). | Build output + throttled cold-start timing. |
| D9 | P2? | Sign-in → Request access | Playwright **physical** clicks repeatedly produced sign-in validation instead of switching mode, while a DOM `.click()` switches correctly and jsdom tests pass. Unresolved: automation artifact vs real pointer bug. | If real: prospective staff cannot request access — the only entry path. Must be settled first in 11.1. | UP #3/#9 | Reproduce with real pointer coordinates; fix handler/focus order if confirmed; add browser test using physical click. | Playwright physical-click test green. |
| D10 | P3 | Calendar week view (`calendar-desktop.png`) | Event blocks truncate patient name and reason with ellipses at desktop width. | Scan cost; mitigated by click-through. | UP #6 | Two-line clamp with full text in aria-label + detail popover (11.4). | Screenshot + screen-reader name check. |
| D11 | P3 | Settings (`settings-*.png`) | Page is a single Google Calendar card with large empty space. | Dead screen; no clinic identity/settings home. | UP #17 | IA pass in 11.1: group integrations/clinic facts honestly present in data. | Screenshot review. |
| D12 | P2 | Patient create/edit (longest journey) | ~20-field single-scroll form; sections stack far below the fold; treatment + files panels compete with demographics. | Cognitive load, missed required fields on mobile, error scroll-back cost. | UP #11/#12/#19 | Progressive disclosure or stepped sections preserving one-save semantics and sticky actions (11.4); no behavior change to validation/RPCs. | Task-timing test on mobile fixture; error-summary jump test. |
| D13 | P2 | Auth/session (`guards.tsx`, `AuthProvider.tsx`) | Carried Phase 10 concern: intermittent authorization redirects. Code shows event-driven state (`INITIAL_SESSION` dedupe, token-refresh re-evaluation, capability guard redirecting to `/patients`). | Occasional bounce to sign-in/patients mid-task erodes trust. | UP #1, UP3 #17 | Instrument state transitions in 11.5; fix race (likely refresh/profile refetch) without weakening checks. | Instrumented reproduction + regression test. |
| D14 | P2 | Native calendar (`primitives/calendar.tsx`) | Keyboard users Tab through 42 day cells; no grid arrow-key navigation (DayPicker had roving tabindex). Labels/`aria-pressed` are correct. | Slow keyboard path for the primary date-selection control. | UP3 #7, UP #7 | Roving tabindex + arrow/Home/End/PageUp/PageDown grid keys (11.4). | Keyboard-only E2E; axe grid pattern check. |
| D15 | P2 | Access requests (carried from 10.2) | Global anonymous quota can be exhausted by distinct-email flood; terminal `access_requests` rows are never retained/pruned (display caps at newest 200). | Sign-up availability under abuse; slow table growth (bounded rate). | UP3 #16-adjacent (policy) | 11.5: decide ingress abuse control (edge/IP or challenge) and a terminal-row retention window with operator approval; no silent deletion. | Rate-limit suite + retention fixture test if approved. |
| D16 | P3 | Motion system | Global reduced-motion guard flattens *all* durations to 0.01 ms, including opacity/state feedback that ux-motion says to preserve-gentler. | Reduced-motion users lose confirmation feedback nuance. | UM #12 | Scope the guard: kill spatial transforms, keep short opacity fades (11.1/11.4). | Reduced-motion capture comparison. |

**Positive findings to preserve:** command palette speed (Ctrl/Cmd+K),
sticky mobile save bar on forms, visible focus rings, text+color status
chips, skeletons on routes, lazy Sonner with replay, ranked-figure
dashboard (per DESIGN.md), native calendar's correct sizing/dots.

## PWA capability and offline-security matrix

| Capability | Android Chrome | iOS Safari | Desktop Chrome | Firefox/Samsung | Today (evidence) |
| --- | --- | --- | --- | --- | --- |
| Install prompt | `beforeinstallprompt` | none (Share → Add) | address-bar install | varies | **Broken**: manifest unlinked, icon paths wrong (D2) |
| App shell offline | SW cache | SW cache (supported) | SW cache | SW cache | **Absent**: blank page offline (D1) |
| Session restore offline | token in localStorage | same (eviction-prone) | same | same | Session persists in localStorage; Auth auto-refresh needs network |
| Storage persistence | evictable w/o engagement | 7-day cap w/o install | persistent-ish | varies | No `navigator.storage.persist()` call; sidebar prefs only |
| Haptics | `navigator.vibrate` | **unsupported** | n/a | Android only | Not used; policy in UP3 #18 |
| Push | possible | 16.4+ installed only | possible | partial | Out of scope; none exists |
| Clinical data caching | — | — | — | — | **Forbidden by policy** (UP3 #14): shell/static assets only |

Security posture for 11.2: cache only the shell + static assets under a
versioned cache name; never cache `/rest`, `/auth`, `/storage`, or RPC
responses; no Background Sync/mutation queues; update prompt on new SW;
`skipWaiting` only after user consent.

## Proposed visual direction (for approval in the plan)

Refine within the incumbent **Evidence Journal** world — this is an Operate
surface, so identity lives in precision, not novelty (DESIGN.md already
made the distinctive choices: plum brand panel, blue action ink, pink form
register, ranked figures, hairlines over shadows). Phase 11 changes
*behavior and completeness*, not the palette or type system:

- Keep Outfit/Manrope; load from **one** source (fontsource, self-hosted).
- Keep tokens; fix manifest theme to brand plum `#603b75`.
- One responsive pattern for tables (stacked rows) reused by Dashboard,
  Team directory, Patients.
- Motion: existing CSS/Radix language, durations per ux-motion bands;
  no new animation dependencies.
- The single authored moment worth spending: the day-start Overview —
  ranked figures + hour track already carry it; polish, don't add chrome.

## Carry-forward disposition

| Phase 10 item | Phase 11 home |
| --- | --- |
| Anonymous quota exhaustion / retention | D15 → 11.5 |
| Native calendar usability/a11y | D10/D14 → 11.4 |
| Entry chunk >500 kB | D8 → 11.3 |
| Startup/auth feedback, intermittent redirects | D13 → 11.5 (feedback polish 11.1) |
| Render counts, cold start, mobile memory | 11.3 (methodology in §Method) |
| Lazy Sonner | Verified (10.2 test); keep |
