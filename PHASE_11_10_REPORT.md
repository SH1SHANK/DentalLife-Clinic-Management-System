# Phase 11.10 — Visual Depth and Elevation Architecture

Branch: `codex/phase-11-product-experience` (PR #9). Visual tokens are pure
CSS; no new dependencies (see §7). The functional/privacy carry-overs were
landed first in an isolated commit (`281c19f`).

## 1. Initial visual audit (before-state, 22 captures)

Captured every major route at desktop/mobile plus a dashboard width matrix
(320/390/768/834/1024/1280/1440/1920) in `docs/phase-11/visual-before/`.
Diagnosis, confirmed in the captures:

- **Canvas, sidebar, header, and content differed only by hairline borders**
  and small tonal steps; nothing communicated which surface was above another.
- **Inputs were flat white rectangles** indistinguishable from the cards they
  sat on; primary buttons were flat (the shell accent shadow token literally
  resolved to `none` in the app shell).
- **Overlays shared one moderate shadow** (`--shadow-overlay` ≈ elev-3) for
  menus, popovers, dialogs, and toasts alike — no hierarchy among floating
  elements, and dialogs did not read as higher than menus.
- **Calendar explicitly opted out** (`shadow-none` on its cards); the mobile
  patients list sat directly on the canvas with no surface of its own.
- Z-index was ad hoc (`z-50`, `z-[60]`, `z-40`) with no token discipline.
- What already worked and was kept: the surface ladder (canvas → surface →
  surface-low), status color coding, motion tokens, and the 11.8 AuthShell.

## 2. Design-reference findings (principles extracted, not copied)

From Linear/Raycast/macOS/Things/Stripe/Notion-class systems, the transferable
rules applied: (1) elevation is **semantic** (surface role), not decorative;
(2) shadows are **layered** — a tight contact shadow plus a wide ambient one,
with a 1px edge ring/shadow-border doing most of the separation work;
(3) one consistent light direction (from above: contact below, highlight on
the top inset edge); (4) interactive controls get a small lift, content
surfaces get almost none; (5) tonal steps carry most hierarchy, shadows only
reinforce. DentalLife keeps its clinical blue/plum identity and density.

## 3. Semantic elevation specification

Tokens in `src/shared/styles/index.css` (`@theme --shadow-elev-*`, consumed
as `shadow-(--shadow-elev-N)`), neutral-slate tinted, layered:

| Level | Token | Role | Used by |
| --- | --- | --- | --- |
| −1 | `--shadow-elev-recessed` | inset well | Input, Textarea, Select trigger, Skeleton, inset panels |
| 0 | — | canvas (`--color-background`) | page background |
| 1 | `--shadow-elev-1` | workspace surface | Card primitive, calendar cards, DayTrack blocks, mobile patients list, dashboard hero band |
| 2 | `--shadow-elev-2` | raised control | Primary buttons (`--shell-accent-shadow`), AuthShell card |
| 3 | `--shadow-elev-3` / `-3-up` | floating navigation | Shell header, sidebar edge (custom right-edge shadow in `shell.css`), mobile bottom nav, sticky save bar |
| 4 | `--shadow-elev-4` | menus/popovers | `--shell-menu-shadow` (menus, popovers, select content, command surfaces) |
| 5 | `--shadow-elev-5` | dialogs/sheets | Dialog content, ConfirmDialog |
| 6 | `--shadow-elev-6` | transient/critical | Toasts (Sonner class), update prompt |

Stacking is tokenized separately (`--z-nav/header/bottomnav/dropdown/
popover/dialog/sheet/update/toast`; Sonner's own container remains topmost by
design) — elevation never substitutes for stacking order. Legacy
`--shadow-sm/md/lg/overlay` now alias the semantic levels, and every
existing consumer (menus, dialogs, shell controls) inherited the coherence
without call-site churn.

## 4. Surface hierarchy applied

- **Inputs recessed** on `surface-low` with an inset shadow — they now read
  as wells cut into cards instead of floating white boxes (visible in
  dialog/record/auth captures).
- **Sidebar** gets a right-edge directional shadow separating nav from
  workspace; the **header** carries elev-3; **mobile bottom nav** and the
  **sticky patient save bar** carry elev-3-up.
- **Cards** (patients table, team panels, calendar containers, auth card)
  sit at level 1–2; dashboard sections intentionally stay tonal bands
  (hero elev-1) rather than a grid of elevated cards.
- **Dashboard** hero band and DayTrack appointment blocks lifted one level;
  chart/rail information hierarchy otherwise unchanged.
- **Overlays:** menus/popovers/selects level 4, dialogs/confirm level 5,
  toasts/update prompt level 6; dialog scrim already a consistent 45% slate.
- **Mobile:** levels render identically; the patients list gained its own
  elevated surface so rows no longer sit on the raw canvas; bottom-nav
  shadow is upward and does not consume layout space (no overflow/shift in
  captures at 320–390px).

## 5. Component elevation mapping (primitive audit outcome)

Buttons: primary elev-2, secondary elev-1+ring (shell control token), ghost/
link flat (correct — no surface). Inputs/textarea/select: recessed.
Checkbox/radio/toggle: flat with borders (small controls; elevation would
muddy state), focus rings unchanged. Card: elev-1. Table: inherits card.
Badge/Avatar: flat (identity chips). Alert/ErrorState: flat + border (state
carried by color/icon, not elevation). Command palette: dialog-level
(elev-5 via Dialog). Menu/Popover/Select content: elev-4. Dialog/Confirm:
elev-5. Bottom sheets: Dialog elev-5. Tooltip: Radix default surface —
inherits layer tokens where present. Toast: elev-6. Skeleton: recessed.
Empty states: flat (content, not surface). Calendar: container elev-1,
appointment chips tinted by status with elev-1 on DayTrack blocks.

State behavior is unchanged (hover/focus/selected/disabled/loading/error),
motion tokens untouched, no animated shadows, no `will-change`, no filters.

## 6. Showcase

The dev-only showcase (`/_showcase`, still excluded from production) gained
an **Elevation** section: every level −1…6 on the canvas, plus a nested
card → recessed input → raised action composition demonstrating the actual
spatial relationships used in forms and dialogs.

## 7. Dependency note (§12)

No package was added for elevation: Tailwind v4 shadow tokens + CSS custom
properties cover it, and Radix already owns overlay positioning/focus.
Candidates reviewed in 11.9 (Vaul etc.) remain deferred to their phases.

## 8. Accessibility & rendering

Contrast untouched (no text/background pairs changed; WCAG AA posture from
11.1 stands); focus rings unchanged and elevation is never the sole state
indicator (borders/color/labels persist); reduced-motion behavior untouched
(static shadows). Bundle: entry JS 613,365 B raw / 188,162 B gzip (11.9:
614,205 / 188,378 — tokens are CSS-only; showcase stays dev-excluded), CSS
≈ unchanged (114,552 B raw). No layout properties changed; captures at
320–1920px show no overflow or shift. Existing Playwright visual snapshots
pass **without** tolerance changes — the elevation delta is intentionally
subtle at screenshot scale, which the before/after pairs in
`docs/phase-11/visual-{before,after}/` demonstrate side by side.

## 9. Functional & privacy carry-over resolutions (§16)

- **Patient search privacy:** `?q=` URL persistence (11.9) removed.
  Search terms now live only in ephemeral in-memory module state
  (`patients/model/search-context.ts`); back-navigation restoration kept,
  nothing in URL/history/storage. This also surfaced and fixed a latent bug:
  the header search input was uncontrolled, so restored state never reached
  the DOM — it now seeds via `defaultValue`.
- **Optimistic concurrency:** appointment-status rollback is
  compare-and-restore (`optimistic-status.ts` + 4 unit tests): an entry a
  newer successful mutation changed is never overwritten by an older
  rollback.
- **Authorization freshness (corrected claim):** re-verification is
  *event-triggered* (focus **and** visibility-return, added in 11.10)
  against a 60s freshness window — not a timer-bound 60s guarantee. The
  11.9 report's "~60s bound" wording is superseded by §3 of this report and
  the provider comment; actual exposure is until the next such event after
  the window, with RLS denying new reads immediately throughout.
- **HTTP cache (concrete evidence):** `docs/phase-11/http-cache-evidence-11.10.txt`
  — static hosts serve `Cache-Control: no-cache` for `/sw.js`, `/index.html`
  and the manifest; authorized PostgREST responses carry no freshness or
  validator headers, and three consecutive identical authorized fetches
  produced three network requests in a real Chromium session. Browsers
  cannot heuristically cache these responses. Residual: explicit
  `Cache-Control: no-store` on API responses remains a hosting-layer
  operator decision if belt-and-braces headers are desired; nothing in the
  app relies on HTTP caching of clinical data either way.
- **Vitest count 303 → 298 explained:** the removed
  `src/shared/lib/optimistic.test.ts` (Phase 11.3 foundation, zero
  production consumers) held exactly the 5 delta tests; its scenarios
  (pending/confirmed/failed/uncertain transitions) are superseded by the
  mutation-safety + TanStack-patching coverage added in 11.7/11.9/11.10.
  No behavioral coverage was lost — the removed code itself was removed.
- **CI container conflict:** the 11.9 run failed at `supabase start` with a
  Docker name conflict on a helper container (`Database helper was not
  created within 30 seconds` + already-in-use name) — a runner-side
  container-reuse race in the hosted environment, not reproducible from
  repository code (no workflow changes in 11.9; rerun green, subsequent
  runs green). Remaining uncertainty: whether GitHub-hosted runners can
  retain a same-named helper from a prior step; mitigations available if it
  recurs (explicit `supabase stop`/clean step or stack-name uniquification)
  are noted here but not introduced without evidence of recurrence.
- **Access-request retention:** decision doc updated to propose the 30-day
  terminal-retention policy; still pending operator approval, unimplemented.

## 10. Regression inventory & remaining limitations

Vitest 302 passed, Playwright 39 passed (incl. updated search-context test),
lint at baseline, arch OK, precache validation green. Limitations:
elevation is intentionally restrained — reviewers expecting stronger lift
should judge from the before/after pairs, and 11.11 (material/tonal
refinement) is the place to deepen surface treatments; dark-mode shadow
values exist only in the shell token layer (the app is light-scheme today);
the flowchart of levels is documented in DESIGN.md for 11.12's dynamic
elevation work to build on.

Commits: `281c19f` (carry-overs), `f34c4df` (search restoration fix),
`a708eec` (elevation system), `9170a17` (report/evidence) + this
SHA-recording commit. Remote CI on PR #9 at `9170a17`: all three jobs
green.
