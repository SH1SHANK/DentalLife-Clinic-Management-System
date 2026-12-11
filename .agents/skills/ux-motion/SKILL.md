---
name: ux-motion
description: Native-first motion principles for DentalLife (Operate-mode clinical app). Use for any animation, transition, or interaction-feedback decision.
---

# UX Motion — DentalLife (20 principles)

Provenance: distilled for Phase 11 from the impeccable skill references
(`animate.md`, `foundations.md`) installed locally. The originally supplied
`ux-motion` file was not located on disk; replace this distillation verbatim
if the source is provided. DentalLife is an **Operate** surface: motion serves
feedback, state, and continuity — never page-load choreography.

## Principles

1. Motion explains state, relationship, or hierarchy, or carries one authored
   focal moment. Decoration without purpose is animation debt.
2. Operate/Read surfaces keep routine transitions fast; users never wait
   through entrances. One rehearsed focal sequence maximum per surface.
3. Durations: 100–150 ms immediate feedback; 150–300 ms routine state change;
   300–500 ms layout/overlay/view transitions; 500–800 ms only a deliberately
   authored focal entrance.
4. Exit faster than entrance.
5. Natural deceleration `cubic-bezier(0.16, 1, 0.3, 1)` for confident
   arrivals. No bounce/elastic by reflex.
6. Transform and opacity are the reliable foundations. Do not casually animate
   `width/height/top/left`/margins — use FLIP, transforms, or grid techniques.
7. `will-change` only during a known animation. Bound blur/filter/shadow/
   canvas work to isolated regions.
8. Content is visible by default; a failed or slow script never hides the page.
9. Hover never moves a neighbor or its pointer target: keep the hovered
   element still, let a child carry motion. Delay only on hover-in, never on
   leave.
10. Sibling stagger only when a list appears as a list; cap total delay.
11. Interruptible by construction: CSS transitions/keyframes for declarative
    state; Web Animations API for interruption, sequencing, dynamic values.
12. Every animation needs a `prefers-reduced-motion` path: remove/reduce
    spatial movement, preserve opacity/color/state feedback that carries
    meaning. Reduced motion means gentler, not zero feedback.
13. Nonessential loops stop offscreen/hidden. No autoplay loops in app UI.
14. Native-first: CSS transitions/keyframes before any library; never add a
    dependency for an effect the existing stack expresses cleanly.
15. View Transitions / shared-element motion only when continuity across
    states is the point being communicated.
16. One material idea per surface (continuity, focus/depth, reveal, state) —
    do not stack techniques for spectacle.
17. Long feedback feels like latency: acknowledge user-initiated actions
    within ~100 ms (pressed state, pending spinner, optimistic apply where
    the mutation policy allows).
18. Optimistic motion must stay truthful: if the server can reject, the UI
    must show pending and roll back visibly — never present unconfirmed
    clinical or authorization state as settled.
19. Measure on target devices/viewports, normal and reduced-motion, before
    calling motion smooth. A single screenshot is never evidence.
20. Deletion test: if removing the animation loses no meaning, remove it.

## Review criteria

- [ ] Every animation maps to feedback, state, relationship, or the one
      focal moment — named in the PR description.
- [ ] Durations inside the bands above; exit ≤ entrance.
- [ ] Reduced-motion capture/inspection shows feedback still legible.
- [ ] No layout-property animation; no unbounded blur/shadow regions.
- [ ] Keyboard and repeated-use interruption behave correctly.
