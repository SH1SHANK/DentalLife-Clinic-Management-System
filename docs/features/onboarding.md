# Interactive onboarding — "Your first day at DentalLife"

The first-run experience is an action-driven tour **inside the real
application** (no slide deck): an arrival welcome dialog, then spotlight
coachmarks anchored to real controls as the user navigates Dashboard →
Patients → Calendar, practices on isolated in-memory demos, explores the
command palette, personalizes theme/accent, and optionally sets up a passkey.

## Architecture (`src/features/onboarding/engine/`)

- `types.ts` — chapter definitions and the tour phase union
  (`welcome → preparing → navigating → waiting-target → revealing →
  awaiting-action → transitioning → paused → completed/exited`).
- `TourHost.tsx` / `TourHostImpl.tsx` — `TourHost` is a tiny
  lazy-loading shell gate (`React.lazy` + `ErrorBoundary` fallback `null`)
  that keeps the engine, chapters, and practice demos out of the
  returning-user bundle until a start/replay flag or `dentallife:tour-start`
  event triggers `TourHostImpl`.
- `useTour.tsx` — `TourProvider` + reducer state machine with
  attempt-token cancellation; route synchronization, scroll-into-view on
  target arrival, action detection (route change, target click, command
  palette open → close exploration), replay/resume.
- `targets.ts` — bounded `waitForTarget(id)` for visible
  `[data-onboarding-target]` elements (`querySelectorAll` picking the
  first visible candidate across desktop/mobile layouts, 3000ms cap,
  never traps).
- `Spotlight.tsx` — full-viewport SVG `<mask>` (`rx=10`) rounded cutout
  with transparent pointer-blocking frames (`z-[43]`), synchronized via
  an interruptible 280ms ease-out rAF tween.
- `Coachmark.tsx` / `ArrowGuide.tsx` — content-aware anchored cards
  (`compact` / `standard` / `rich` / `practice` widths, `z-[45]`,
  viewport-aware flip + clamp, 3px progress track, screen-reader
  progress announcement) and drawn Bézier arrows (`z-[44]`, anchored
  from the card's outer edge to the spotlight's outer boundary); both
  instant under reduced motion.
- `audio/onboarding-score.ts` — lazy-loaded 102 BPM `Cmaj9` procedural
  Web Audio adaptive score (vertical layering across welcome,
  workspace, discovery, practice, reflective breakdown, and completion,
  with beat-quantized transition accents).
- `chapters.tsx` — narrative chapters + `resolveTourChapters`
  (role/capability filtering) + modal `WelcomeStep` arrival card.
- `persistence.ts` — v2 marker `dentallife:onboarding:v2:<userId>`
  (sanitized, memory fallback) and the one-shot tour-start flag +
  `dentallife:tour-start` synchronous event.

Chapters: `workspace → patients → calendar → practice → clinical →
find → personalize → passkey (eligible only) → ready`. Progress
denominators always derive from the frozen snapshot plan; step
indices map into the current variant on resume (steps before the
insertion point are stable across variants).

## Targets

Stable anchors are stamped only where needed:
`navigation.dashboard|patients|calendar|profile`,
`workspace.command-palette`, `dashboard.overview`, `patients.search`,
`patients.create`, `calendar.view-switcher`,
`calendar.create-appointment`, `settings.appearance` (Theme + Accent
colour column), `settings.security`. Register-by-attribute only — never
by CSS class or visible text.

## Safety

- Exploration chapters only navigate/inspect real UI.
- Mutating workflows (`practice` drag scheduling and `clinical`
  connected-day walkthrough) run via the isolated in-memory demos
  (`demo/AppointmentDragDemo.tsx`, `demo/ConnectedDayDemo.tsx`) behind
  a visible "Practice" badge — no production writes, no fake records,
  nothing persisted.
- Passkey setup reuses the shipped adoption panel, voluntary and
  user-initiated only.
- Exit at any point removes spotlight, coachmarks, arrows, listeners,
  and audio; the app stays fully usable even if a chapter fails.

## Sound & Music

Original synthesized SFX palette + separate `musicBus` in
`src/shared/lib/ui-sounds.ts` (arrival signature, press, navigation
tick, spotlight cue, coachmark reveal, drag pickup/drop, neutral
unavailable cue, milestone, completion motif — shared tonal family,
master compressor, `-5 dB` music ducking, rate limited). **Silent by
default in clinic contexts**: onboarding SFX (`dentallife:onboarding-sounds`)
and adaptive background music (`dentallife:onboarding-music`) are
independently opt-in via the welcome card toggles (with preview), the
coachmark header controls, or Profile → Preferences. Nothing is
communicated by sound alone.

## Eligibility, replay, persistence

- Auto-start: legacy v1 eligibility (just-accepted invitation or
  `joined_at` ≥ 2026-12-15) **and** neither v1-done nor v2
  done/skipped; existing users are never forced through again.
- Resume: v2 `in_progress` resumes at the saved chapter.
- Replay: accessible from Profile → Appearance & preferences, the
  account menu, Help & feedback, the Command Palette (`Ctrl/⌘ K`), and
  the mobile More sheet ("Take the DentalLife tour again"); restarts
  with `source: replay` telemetry while leaving account settings,
  passkeys, and preferences untouched.
- The `/welcome` route arms the tour-start flag and redirects to the
  landing page (deep links and return-to are never hijacked — the gate
  only fires from landing surfaces, as before).

## Analytics

Existing governed pipeline only (see `docs/POSTHOG.md`): `onboarding_started`
(first_run/replay), `onboarding_chapter_entered`,
`onboarding_step_completed` (chapter-grouped drop-off is the reliable
series; numeric steps changed meaning at the v1.9.0 boundary),
`onboarding_guided_action_completed`, `onboarding_skipped`,
`onboarding_exited`, `onboarding_completed`. Enums only — no patient
data, form contents, or free text. The satisfaction survey still
fires once at the ready chapter.

## Adding a chapter

1. Add a `ChapterDef` in `chapters.tsx` (stable id, route/target from
   the registry above, `actionKind`).
2. Filter it in `resolveTourChapters` if it is permission- or
   eligibility-gated.
3. Stamp its `data-onboarding-target` anchor at the real control.
4. Add the chapter id to the registry enums in
   `src/infrastructure/posthog/events.ts` (`ONBOARDING_CHAPTERS`).
