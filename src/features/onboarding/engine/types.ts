import type * as React from "react"

/**
 * Interactive onboarding engine contracts (v1.9.x).
 *
 * Narrative content lives in `./chapters.tsx`: it exports
 * `TOUR_CHAPTERS: ChapterDef[]`, `resolveTourChapters(ctx)` and the
 * `WelcomeStep` component.
 */

export type TourPhase =
  | "inactive"
  | "welcome"
  | "preparing"
  | "navigating"
  | "waiting-target"
  | "revealing"
  | "awaiting-action"
  | "transitioning"
  | "paused"
  | "completed"
  | "exited"

export type TourActionKind =
  | "info"
  | "navigate"
  | "practice"
  | "palette"
  | "personalize"
  | "passkey"
  | "complete"

export type TourStartSource = "first_run" | "replay"

export type CoachmarkPlacement = "top" | "bottom" | "left" | "right"

export type CoachmarkSize = "compact" | "standard" | "rich" | "practice"

/**
 * API handed to a chapter's `renderBody`. `advance`/`onAdvance` are the
 * same callback (guided-action completion); `finish`/`onFinish` persist
 * `done`, emit `onboarding_completed`, and navigate (defaulting to the
 * landing path derived from workspace preferences + capabilities).
 */
export interface TourRenderBodyApi {
  advance: () => void
  onAdvance: () => void
  finish: (path?: string) => void
  onFinish: (path?: string) => void
  /** Signed-in user id ("" when unknown); feeds the passkey panel. */
  userId: string
}

export interface ChapterDef {
  /** Stable chapter id (also the telemetry `chapter` enum value). */
  id: string
  title: string
  body: string
  /** Optional single pill rendered inline beside the title (e.g. "Practice"). */
  badge?: string
  /** Route the host navigates to before revealing this chapter. */
  route?: string
  /** `data-onboarding-target` id of the element to spotlight. */
  targetId?: string
  actionKind: TourActionKind
  /** Short imperative hint shown under the body (e.g. "Select Patients"). */
  actionHint?: string
  coachmarkTitle?: string
  coachmarkBody?: string
  /** Preferred coachmark placement relative to the target. */
  placement?: CoachmarkPlacement
  /** Content-aware width variant (compact/standard/rich/practice). */
  size?: CoachmarkSize
  /** Whether the Coachmark footer should show Continue for rich/practice chapters. */
  showContinue?: boolean
  /**
   * Rich body (practice / clinical / passkey / ready). Rendered inside
   * the coachmark; receives the tour API above.
   */
  renderBody?: (api: TourRenderBodyApi) => React.ReactNode
}

/** Plain rect snapshot of a target element (viewport coordinates). */
export interface TargetRect {
  x: number
  y: number
  width: number
  height: number
  top: number
  left: number
  right: number
  bottom: number
}

export function toTargetRect(rect: DOMRectReadOnly): TargetRect {
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    top: rect.top,
    left: rect.left,
    right: rect.right,
    bottom: rect.bottom,
  }
}
