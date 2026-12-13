import type { Transition } from "motion/react"

/**
 * Phase 13.3 spring presets. Small set by job, not per-component:
 * - responsive: selection indicators, toggles — fast, minimal overshoot.
 * - layout: repositioning/shared elements — smooth, controlled settle.
 * - gesture: drag release (drawer) — preserves velocity, settles predictably.
 * CSS transitions still own simple color/opacity changes; springs are for
 * spatial movement only. `MotionConfig reducedMotion="user"` disables
 * transform/layout animation globally for reduced-motion users (the
 * global CSS guard additionally caps transitions at 60ms).
 */
export const springs = {
  responsive: { type: "spring", stiffness: 550, damping: 32, mass: 0.7 } as Transition,
  layout: { type: "spring", stiffness: 380, damping: 34, mass: 0.8 } as Transition,
  gesture: { type: "spring", stiffness: 320, damping: 30, mass: 0.9 } as Transition,
} satisfies Record<string, Transition>

/** Standard enter easing shared with the CSS --ease-out token. */
export const easeOut: [number, number, number, number] = [0.16, 1, 0.3, 1]
