# Interactive onboarding — "Your first day at DentalLife"

The first-run experience is an action-driven tour **inside the real
application** (no slide deck): an arrival welcome card, then spotlight
coachmarks anchored to real controls as the user navigates Dashboard →
Patients → Calendar, practices on an isolated drag demo, opens the
command palette, personalizes, and optionally sets up a passkey.

## Architecture (`src/features/onboarding/engine/`)

- `types.ts` — chapter definitions and the tour phase union
  (`welcome → preparing → navigating → waiting-target → revealing →
  awaiting-action → transitioning → completed/exited`).
- `useTour.tsx` — `TourProvider` + reducer state machine with
  attempt-token cancellation; route synchronization, action detection
  (route change, target click, palette-open observer), replay/resume.
- `targets.ts` — bounded `waitForTarget(id)` for
  `[data-onboarding-target]` elements (3000ms cap, never traps).
- `Spotlight.tsx` — SVG-frame dimming with a spring-traveling ring;
  dimmed areas block clicks, the hole passes them through.
- `Coachmark.tsx` / `ArrowGuide.tsx` — anchored cards (viewport-aware
  flip + clamp) and drawn Bézier arrows; both instant under
  reduced motion.
- `chapters.tsx` — narrative chapters + `resolveTourChapters`
  (role/capability filtering) + `WelcomeStep` arrival card.
- `persistence.ts` — v2 marker `dentallife:onboarding:v2:<userId>`
  (sanitized, memory fallback) and the one-shot tour-start flag.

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
`calendar.create-appointment`, `settings.appearance`,
`settings.security`. Register-by-attribute only — never by CSS class
or visible text.

## Safety

- Exploration chapters only navigate/inspect real UI.
- Mutating workflows are taught via the isolated in-memory demos
  (`demo/`) behind a visible "Practice" badge — no production writes,
  no fake records, nothing persisted.
- Passkey setup reuses the shipped adoption panel, voluntary and
  user-initiated only.
- Exit at any point removes spotlight, coachmarks, arrows, listeners,
  and audio; the app stays fully usable even if a chapter fails.

## Sound

Original synthesized palette in `src/shared/lib/ui-sounds.ts`
(arrival signature, press, navigation tick, spotlight cue, milestone,
completion motif — shared tonal family, master compressor, rate
limited). **Silent by default in clinic contexts**: onboarding sound
is opt-in via the welcome card toggle (with preview) or Profile →
Preferences → "Onboarding sounds"; the preference persists per
device (`dentallife:onboarding-sounds`) and applies immediately.
General UI sounds keep their separate existing mute. Nothing is
communicated by sound alone.

## Eligibility, replay, persistence

- Auto-start: legacy v1 eligibility (just-accepted invitation or
  `joined_at` ≥ 2026-12-15) **and** neither v1-done nor v2
  done/skipped; existing users are never forced through again.
- Resume: v2 `in_progress` resumes at the saved chapter.
- Replay: Profile → Appearance & preferences ("Replay the first-run
  tour on this device") restarts with `source: replay` telemetry;
  account settings, passkeys, and preferences are untouched.
- The `/welcome` route now just starts the tour in-app and redirects
  to the landing page (deep links and return-to are never hijacked —
  the gate only fires from landing surfaces, as before).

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
