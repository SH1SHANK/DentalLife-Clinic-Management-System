---
name: ui-principles
description: Core UI/flow principles for DentalLife clinical and administrative workflows. Use when designing or reviewing any screen, flow, or interaction.
---

# UI Principles — DentalLife (19 principles)

Provenance: distilled for Phase 11 from the impeccable skill references
(`critique-rubric.md` Nielsen heuristics + cognitive-load assessment,
`mode-operate.md`) and DESIGN.md. The originally supplied `ui-principles`
file was not located on disk; replace verbatim if provided.

## Nielsen core (1–10)

1. **Visibility of system status** — pending, saving, syncing, and stale
   states are named in the UI, within ~100 ms of the action.
2. **Match the real world** — clinic language and conventions (OP numbers,
   IST times, DD/MM/YYYY) over system language.
3. **User control and freedom** — cancel, escape, undo where safe; dialogs
   always exit without saving.
4. **Consistency and standards** — same component, same behavior; an action
   keeps one name through the whole flow ("Save changes" → toast "Saved").
5. **Error prevention** — constraints and confirmation at the point of harm;
   prefer making the wrong action impossible over recovering from it.
6. **Recognition over recall** — visible options, recent patients, filled
   defaults; never require remembering an OP number from a previous screen.
7. **Flexibility and efficiency** — accelerators (Ctrl/Cmd+K palette, `/`
   search focus) for experts, plain paths for everyone else.
8. **Aesthetic and minimalist design** — per DESIGN.md: ranked figures on a
   shared baseline, one accent band per screen, flat by default, hairlines
   before containers.
9. **Error recovery** — plain, specific, next-step copy; errors never
   apologize and never leave the user without a path forward.
10. **Help in context** — inline hints at the decision point, not manuals.

## Cognitive load (11–19)

11. **No wall of options** — group and progressively disclose long forms
    (the patient form is the current stress case); one decision at a time.
12. **No memory bridges** — carry context (patient, date, entered values)
    across steps; never make the user retype or remember.
13. **No hidden navigation** — current location and way back always visible,
    including mobile drawer state.
14. **No jargon barrier** — words users know ("Sign in", "New appointment"),
    sentence case, no filler.
15. **Visual noise floor** — one accent ink per screen region (DESIGN.md One
    Accent Rule); status color only for real states.
16. **Consistent patterns** — identical situations use identical components
    and copy; surprises are bugs.
17. **One multi-task demand at a time** — one primary action per view/section.
18. **No context switches** — patient context survives navigation (palette,
    calendar ↔ record); deep links restore the same place.
19. **Working-memory budget** — ≤4±1 chunks per decision surface; split
    larger decisions into steps.

## Review criteria

- [ ] Primary action per view is obvious in a 2-second scan.
- [ ] Every async state (loading/pending/error/stale) is designed, not default.
- [ ] Copy is plain, active-voice, consistent action naming end-to-end.
- [ ] A first-time staff user can finish the task without training.
