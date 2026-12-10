# Phase 11 — Implementation Plan (from the 11.0 audit)

Authority: `PHASE_11_AUDIT.md` defect register (D1–D16). Mode: **Operate**
throughout — refinement of the Evidence Journal world, no wholesale
redesign, no new heavyweight dependencies, no production deployment at any
subphase without separate approval. Every subphase preserves the 769-check
regression baseline (or better, with equivalents documented) and ships
desktop/tablet/mobile screenshots.

Global constraints (all subphases)

- Clinical, authorization, transactional, and privacy guarantees unchanged;
  UI work must not weaken RLS/RPC checks or bypass capability guards.
- Native-first motion only (`.agents/skills/ux-motion`); no Motion/framer
  style dependencies. CSS transitions/keyframes + Radix `data-[state]`.
- No persistent client caching of clinical data; no offline mutation queues
  (UP3 #14/#16). Optimistic UI only where idempotent and reversible.
- Each subphase: focused diff, full local verify, screenshots at
  360/834/1440, defect verification method executed and recorded.

## 11.1 Foundation fixes (audit D2–D7, D9, D11, D16) — first

Scope: installability mechanics and mobile completeness, no flow redesign.

- Manifest: link from `index.html`, correct icon paths, theme/background →
  brand plum; `apple-mobile-web-app-capable` + status-bar meta; verify
  200s for manifest and every icon. *(D2)*
- Fonts: remove the Google Fonts link (fontsource stays; it is self-hosted
  and matches DESIGN.md's token names). *(D8, font half)*
- Responsive tables: one stacked-row pattern applied to Dashboard schedule,
  Team directory, Patients search field (D3–D6); profile email wrap (D5);
  sidebar identity block (name + truncated email with accessible name) (D7).
- Settings IA: group existing real content (Google Calendar card first,
  clinic facts that already exist in data) — no invented settings. *(D11)*
- Reduced-motion scoping: keep ≤150 ms opacity feedback, remove spatial
  transforms (aligns global guard with UM #12). *(D16)*
- Settle D9: reproduce the Request-access physical-click anomaly with real
  pointer coordinates; fix or close with a browser regression test.

Acceptance: Lighthouse installable (or documented blocker); zero horizontal
overflow at 360 px on D3/D4 routes; font payload single-source; D9 test
green; 769 baseline preserved; before/after screenshots in the PR.

## 11.2 PWA shell and offline honesty (D1)

Scope: hand-rolled minimal service worker (no Workbox dependency unless
justified against the no-dependency rule): versioned app-shell cache
(document, JS/CSS assets, icons, fonts), network-first for navigations with
offline fallback page, cache-first for hashed static assets, stale-cache
purge on activate. Offline UI state: banner + disabled mutations with
"You're offline — changes not saved" (no queue). Update flow: prompt when a
new SW is waiting ("Reload to update"), never force mid-task. iOS: in-app
install hint on the sign-in screen (Share → Add to Home Screen), shown once,
dismissible. `navigator.storage.persist()` requested after sign-in.

Acceptance: offline reload shows shell + honest offline state (screenshot);
Cache Storage audit proves no `/rest|/auth|/storage` responses cached;
update prompt appears on new deploy; deep links work online/offline-shell;
E2E offline test green; install on Android + manual iOS path documented.

## 11.3 Performance (D8)

Scope: entry chunk <500 kB raw. Actions in expected order: prune
`dialog`/`patients` shared-chunk bloat via import audit; route-level
splitting for rarely-first-run surfaces (settings/team dialogs); remove
duplicate font payload (with 11.1); React render profiling on Calendar and
Dashboard (memo boundaries around lanes/lists — measure first); cold-start
and throttled-CPU (4×) LCP/CLS/INP baselines on mobile viewport; memory
check on the patient list at 500+ rows (pagination already bounded — verify
no unbounded rendering). CI: bundle-size budget check failing >500 kB entry.

Acceptance: entry <500 kB raw with CI gate; before/after throttled timings
recorded; CLS ≈ 0 on dashboard/patients; no behavior regressions (769 suite).

## 11.4 Calendar and long-form UX (D10, D12, D14)

Scope: native calendar to full grid-pattern keyboard support (roving
tabindex, arrows, Home/End, PageUp/Down month), selected/today/disabled
semantics preserved; week-view event density (two-line clamp, full
accessible name, detail popover on tap intentionally — keep click behavior
identical). Patient form: progressive disclosure by section (details →
contact → clinical → treatments/files) with the same single save, same
validation, same RPC payload, error summary that scrolls/focuses the first
invalid field; appointment dialog becomes a bottom sheet on mobile with
the same fields. No optimistic clinical writes (UP3 #16).

Acceptance: keyboard-only E2E for date selection; mobile task-timing
(create patient, book appointment) recorded vs 11.0 baseline; screenshots;
769 suite green (form tests updated equivalently where structure changed).

## 11.5 Auth, access-request abuse, and retention (D13, D15)

Scope: instrument auth state transitions (local, privacy-safe counters) to
reproduce and fix intermittent redirects — fix must not weaken any check:
initializing/blocked states stay honest, no flash of wrong role. Decide the
access-request abuse control with explicit approval options: (a) keep
DB-native cap + document, (b) move ingress behind the existing rate-limited
edge path with per-IP limiting, or (c) bot challenge on the public form —
each costed against the Free-tier budget; implement only the approved one.
Terminal `access_requests` retention: propose a window (e.g. rejected/
approved older than N days) and a pruning job; apply only with approval and
an audit note. Startup feedback: skeleton geometry matched to final layout
(CLS), sign-in pending state ≤100 ms acknowledgment.

Acceptance: redirect reproduction documented and regression-tested; abuse
decision recorded with rationale; retention (if approved) fixture-tested;
no change to RPC authorization semantics (pgTAP green).

## 11.6 Final acceptance

Full 769-equivalent regression run, fresh-stack replay, Playwright visual
refresh at three widths, a11y pass (contrast tokens, focus order, keyboard
journeys, reduced-motion captures), offline/PWA matrix re-verified on
Android Chrome + iOS Safari (device or browser-accurate simulation),
performance re-measure vs 11.0 baseline, `PHASE_11_REPORT.md` mirroring the
Phase 10 report structure. Stop for merge approval; deployment remains a
separate explicit decision.

## Sequencing notes

- 11.1 and 11.2 are independent and can land in either order; 11.3's font
  work shares files with 11.1 — do fonts once, in 11.1.
- 11.4's form restructuring is the largest behavioral diff; it goes after
  the PWA shell so its UX measurements are taken on the installed shell.
- D9 (Request-access click) gates 11.5: if it is a real pointer bug, the
  anonymous ingress UX fix rides in 11.1, not 11.5.
- Nothing in Phase 11 requires new backend infrastructure; 11.5 option (b)
  is the only candidate and is explicitly approval-gated.
