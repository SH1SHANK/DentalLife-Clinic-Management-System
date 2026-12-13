# Phase 11.14 — Application-Wide Aesthetic Refinement

Branch: `codex/phase-11-product-experience` (PR #9). Builds on 11.10–11.13
systems; no new dependencies, no backend changes.

## 1. Independent visual audit (fresh eyes, before-state)

Before-state = `docs/phase-11/visual-11.11-state/` (22 captures). Judged as a
third-party reviewer, per route:

- **Overview:** pretty but passive — five statistics competed at similar
  weight; the one thing that needs action (next appointment) was a text
  fragment inside the greeting paragraph. First attention went to the big
  "1", not to what to do next. Severity: high.
- **Patients:** table floated on canvas with insufficient separation from
  the page background at desktop; at extreme text scaling the card pushed
  past the viewport (documented 11.13 limitation). Mobile list sat on raw
  canvas. Severity: high (overflow), medium (separation).
- **Patient record:** every section was an identical bordered card —
  identity, contact, and clinical sections fragmented equally; nothing
  distinguished the primary editable column from supporting rail cards
  except position. Severity: high (flagship screen).
- **Calendar:** clean grid; appointment pills very flat at month density;
  week blocks relied on border color alone. Severity: medium.
- **Team:** pending requests (the actionable queue) looked identical in
  weight to the directory below them. Severity: medium.
- **Profile:** identity and edit forms were a stack of identical white
  cards — no identity moment. Severity: medium.
- **Auth:** already cohesive (11.8); reserved judgment: calm, correct,
  left alone. **Shell:** coherent after 11.10; sidebar active state and
  header shadow worked; no change warranted beyond verification.

## 2. Design-reference findings

Linear/Raycast/macOS-class products share: one clear focal element per
screen (everything else steps down in contrast), tonal bands instead of
card grids for primary content, actionable queues elevated one level above
reference data, and hairline dividers inside a surface rather than borders
around every section. Applied as principles, with DentalLife's clinical
blue/plum identity retained.

## 3. Critique passes

### Pass 1 — Composition (implemented, `5c051c6`)
- Dashboard: next-appointment becomes an elevated white strip on the hero
  band (the single focal element), with its time in tabular semibold and
  the primary action attached. Greeting/figures step down around it.
- Patient record: identity/contact/clinical sections lose their repeated
  bordered-card treatment on desktop → open groups with heading rules and
  spacing (proximity grouping); treatments/files remain bordered rail
  cards as supporting surfaces. Mobile markup unchanged.
- Team: pending-requests card elevates to elev-2, directory stays elev-1.
- Calendar: appointment pills and week blocks gain contact shadow beneath
  their status accent (inline shadow string extended, not a new system).
- **Rejected:** wrapping dashboard figures in cards (card soup — §2/§7 of
  brief warnings); restructuring the record into tabs (breaks the
  established section-nav model and save flow for no measured gain).

### Pass 2 — Visual craftsmanship (implemented, same commit)
- Profile identity card becomes a primary-soft tonal band at elev-2 (the
  identity moment), edit cards remain elev-1.
- Table containment engineering fix (below) removes the last structural
  wart found in Pass 1 captures.
- Micro-audit re-checked: sidebar active bar + press (kept), checkbox
  table offset (kept), kbd chip alignment (kept), dialog close placement
  (kept — titles are short by construction), status-chip proportions
  (kept), thin scrollbars (kept). No arbitrary pixel offsets added.

### Pass 3 — Integrated experience (verified, this report)
- Recaptured all routes (320–1920 + zoom200) after Pass 1/2; compared
  against `visual-11.11-state/`. Interactions re-verified via the full
  E2E suite (39 tests incl. optimistic workflows, auth, PWA) — no
  workflow or focus behavior changed.
- Recordings from 11.12 remain representative for overlays/motion
  (unchanged this phase except surface tones).
- Remaining accepted weaknesses: dashboard figures remain a uniform row
  (deliberate — the focal strip above carries the hierarchy); auth is
  intentionally quiet; dark-scheme material values remain shell-only
  (light-scheme product today).

## 4. Route-by-route improvements

| Route | Change |
| --- | --- |
| Overview | Next-appointment elevated strip; metric hierarchy via tokens (11.13) stands |
| Patients | Table contained at extreme scaling (below); tonal header + selected surfaces (11.11) stand; mobile list surface (11.11) stands |
| Patient record | Main column de-fragmented (open groups + heading rules); rail cards retained; sticky save bar elev-3-up (11.10) |
| Calendar | Pills/blocks contact shadow under status accent; grid lines inherit refined divider |
| Team | Pending queue elev-2 over directory elev-1 |
| Profile | Identity tonal band elev-2 |
| Settings/Auth/Shell | Audited, kept (already coherent); no churn for its own sake |

## 5. Text-scaling overflow — resolved with evidence

Root cause: flex ancestors defaulted to `min-width:auto`, so the patients
table's min-content width expanded the card past the viewport at 200%
root font (carried from 11.13). Fix: `min-w-0` on Card primitive,
PatientsPage root, and the shell scroll/content wrappers
(`app-shell.tsx`). Measured in Chromium at root font-size 32px (200%) and
64px (400%): `document.scrollWidth == innerWidth` (1280) at both, card
right edge at 1232px/1184px respectively — **no page-level horizontal
overflow**; the table scrolls/truncates inside its container. This is
root-font scaling evidence, not a claim of full WCAG text-spacing
compliance; browser-zoom reflow follows the same rem-based layout.

## 6. Visual quality rubric (diagnostic, 1–5 per route, before → after)

| Route | Hierarchy | Typography | Depth/material | Density | Responsive | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Overview | 3→4 | 4→4 | 3→4 | 4→4 | 4→4 | focal strip added |
| Patients | 4→4 | 4→4 | 3→4 | 4→4 | 3→5 | overflow fixed |
| Patient record | 3→4 | 4→4 | 3→4 | 4→4 | 4→4 | de-fragmented |
| Calendar | 4→4 | 4→4 | 3→4 | 4→4 | 4→4 | block contact shadow |
| Team | 3→4 | 4→4 | 3→4 | 4→4 | 4→4 | pending elevated |
| Profile | 3→4 | 4→4 | 3→4 | 4→4 | 4→4 | identity band |
| Settings | 4→4 | 4→4 | 4→4 | 4→4 | 4→4 | already coherent |
| Auth | 4→4 | 4→4 | 4→4 | 5→5 | 4→4 | intentionally calm |
| Shell/nav | 4→4 | 4→4 | 4→4 | 4→4 | 4→4 | verified, kept |

Scores are reviewer judgments from the captures, not measurements; the
moves are concentrated where the audit found real deficits (focal point,
queue elevation, flagship fragmentation, overflow).

## 7. Accessibility & performance

No contrast pairs changed this phase (tokens already measured in 11.11);
focus, targets, reduced-motion, and keyboard behavior untouched.
Bundle: entry JS 613,760 B raw / 188,230 B gzip (identical to 11.13 —
class-string-only changes in JS/TSX), CSS 119,339 B raw / 23,790 B gzip
(+92 B). No new requests, no filters/blur, no layout-property animation.
Visual snapshots pass at original tolerances.

## 8. Outstanding items carried honestly

- 200% root-font table *content* still truncates/scrolls inside its card
  (page itself never overflows — §5 measurements); a stacked-card
  transformation at extreme scaling remains a possible 11.15 candidate.
- Dark-scheme material remains shell-token-only (app is light-scheme).
- HTTP-cache `no-store` and access-request retention remain operator
  decisions (unchanged, documented in 11.11 §8).

## 9. Regression inventory

Vitest 308 passed, Playwright 39 passed (incl. updated search-context and
optimistic-workflow suites), lint at baseline, arch OK (208 files),
precache validation green (55 entries / 2,028 KiB). Screenshots:
`visual-11.11-state/` (before) vs `visual-after/` (after, 23 captures
incl. zoom200). Recordings: 11.12 set (overlays/motion unchanged).

Commits: `5c051c6` (composition), `8fa66a2` (table containment),
`702fff6` (report/evidence) + this SHA-recording commit. Remote CI on
PR #9 at `702fff6`: all three jobs green.
