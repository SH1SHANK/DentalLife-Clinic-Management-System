# Dependency Modernization Audit (Phase 11.9 §2–8)

Method: inventoried hand-written implementations across `src/` (3593 lines in
`src/shared/lib` alone), mapped each against installed dependencies first,
then against established candidates. Decisions use the §3 framework
(complexity removed, maturity, TS/a11y, bundle, transitivity, privacy).
Bundle measured on production entry chunk: 11.8 = 612,056 B raw / 187,763 B
gzip; 11.9 = 614,205 B raw / 188,378 B gzip (**+2,149 B raw / +615 B gzip**
for both adoptions combined).

## Implemented replacements

| Custom implementation | Replacement | Lines | Class | Evidence |
| --- | --- | --- | --- | --- |
| Hand-rolled worker-pool in `uploadPatientFileBatch` (cursor + worker spawning + Promise.all fan-out) | `p-limit@7` | −18 bespoke lines; semantics preserved incl. same-operationId phase-resume retries | P1 | patient-files unit suite green (8 tests incl. transient-retry), E2E upload recovery green |
| Class `ErrorBoundary` (getDerivedStateFromError/componentDidCatch/reset plumbing) | `react-error-boundary@6` | −~25 lines net; gains `resetErrorBoundary`/`resetKeys` semantics | P2 | error-boundary component tests green; raw-error non-logging preserved |
| `src/shared/lib/optimistic.ts` (Phase 11.3 reducer/hook foundation, **zero production consumers**) | Removed; TanStack `useMutation`-style cache patching + `mutation-safety.ts` classification supersede it | −~110 lines + its test file | P1 (eliminates a competing abstraction) | grep-verified no imports remained; full suite green |

## Already-adopted mature packages (retained, verified in use)

React Hook Form + Zod (all forms), TanStack Query (all server state since
11.7; mutation cache-patching adopted in 11.9), Radix UI primitives (dialogs,
menus, popovers, selects — including mobile-sheet dialogs), cmdk (palette +
comboboxes), Sonner (toasts), `libphonenumber-js` (phone parsing),
Workbox/vite-plugin-pwa (11.6), Tailwind + CVA/clsx/tailwind-merge,
date-fns **absent** (removed in Phase 10 in favor of the native calendar).

## Retain (custom is demonstrably preferable or domain-specific)

| Implementation | Lines | Rationale |
| --- | --- | --- |
| `src/shared/lib/date.ts` (Kolkata tz, OPD hours, slot math) | 281 | Already Intl-based; encodes clinic timezone/business rules with tests. date-fns-tz/Day.js would add a dependency to re-express the same tested helpers; Temporal is not yet baseline-available in target browsers. Revisit at 11.15 if bundle work opens headroom. |
| Calendar views + scheduling (`CalendarViews.tsx`, overlap/position logic in `appointments/api`) | 572 + ~200 | Scheduling exclusion, Kolkata conversion, and Google-sync semantics are domain rules tested against the real backend. FullCalendar/React Big Calendar would import a heavy rendering model and re-open timezone correctness — deferred, not rejected forever. |
| Connectivity store | 135 | No candidate library models "browser hint + real request outcomes" for this app; TanStack's onlineManager remains a hint layer underneath. |
| Critical-operation registry + BroadcastChannel readiness | 299 | The silent-peer readiness protocol is DentalLife-specific; no library implements it. |
| Mutation-safety classification + same-operationId retry | 92 + upload worker | Encodes the transactional reconciliation contract; p-retry would blind-retry non-idempotent writes if misapplied — explicitly rejected for clinical paths. |
| Toast dedupe/operation-id wrapper over Sonner | 97 | Thin domain policy (storm prevention, durations, haptics) over an adopted library. |
| Haptics capability gate | 59 | Tiny; no mature equivalent with this app's preference handling. |
| Native drag-and-drop file ingest | in section component | Already exists with button-based keyboard paths; react-dropzone would duplicate two working mechanisms. Revisit only if accessibility testing flags the drop targets. |
| Global shortcut listeners (`/` in Patients, Cmd/Ctrl+K in shell) | ~25 | Two listeners total; react-hotkeys-hook adds a dependency and its own global-listener semantics for negligible gain. |
| Auth state machine (11.8) | provider effect | Discriminated union + generation fencing is small, tested, and SDK-lock-aware. XState rejected in 11.8 and reaffirmed: no demonstrable requirement. |

## Defer (P2/P3 — identified future gates, not now)

| Candidate | Assessment |
| --- | --- |
| TanStack Table | Patients/Team lists are server-ordered and bounded (≤50 rows/page); sorting/virtualization not needed. Revisit if directory lists grow. |
| TanStack Virtual | No unbounded lists in clinical workflows today. |
| Vaul | Mobile sheets already work via Radix Dialog `mobileSheet`; a drawer-gesture migration is visual-phase (11.10+) scope with regression risk, not a correctness gain now. |
| FullCalendar / React Big Calendar | See Retain above; evaluate only with a dedicated scheduling-UX gate and timezone test plan. |
| Uppy | Upload lifecycle is RPC-bound (reserve→stage→finalize) with durable operation IDs; Uppy would sit beside, not replace, that domain logic. |
| Zustand | No global client-state problem exists (RHF forms, TanStack server state, React context for auth/shell). Would add a second state idiom. |
| date-fns / Day.js | See Retain. Intl already underpins formatting; the manual helpers are tested domain code. |
| React Aria / Base UI | Radix coverage is sufficient and consistent; a primitive-library migration is an aesthetic-phase decision (11.10+), not 11.9. |
| p-retry | Covered by TanStack retry policy (reads) and same-operationId domain retry (writes). |

## Underutilized installed capabilities (noted for later phases)

- Radix Accordion/Tabs (installed): available for progressive disclosure in
  the 11.10–11.14 visual phases without new dependencies.
- TanStack Query mutation callbacks: now used for optimistic status patching;
  remaining imperative mutation sites (team admin, profile) were evaluated
  operation-by-operation in the safety matrix (PHASE_11_9_REPORT.md §4).
- Sonner `action` + duration plumbing: used for the genuine archive Undo.

## Security/privacy screen

Both adopted packages are small, widely used, MIT-licensed utilities with no
network/telemetry behavior; neither touches clinical data paths beyond
concurrency scheduling and boundary rendering. No new packages were added to
the shipped precache beyond bundled JS in the existing entry chunk.
