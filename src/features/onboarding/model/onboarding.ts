/**
 * First-run onboarding pure model: rollout cutoff, sanitization of the
 * client-side state marker, and the auto-eligibility rule.
 *
 * The persisted marker is intentionally tiny — `{ status, step }` only.
 * No role, email or other profile data is stored; the user id appears
 * solely as the storage-key suffix. Stored values are treated as
 * untrusted on every read (another tab, extension or older build may
 * have written them): unknown statuses discard the marker and steps are
 * clamped into range.
 */

export type OnboardingStatus = "in_progress" | "done"

export interface OnboardingState {
  status: OnboardingStatus
  step: number
}

/**
 * Last valid chapter index; steps are sanitized to `0..MAX_STEP`.
 * 6 is the completion index of the 7-scene passkey variant
 * (welcome…drag, passkey, completion); the 6-scene base variant
 * clamps to its own last index (5) in the page.
 */
export const ONBOARDING_MAX_STEP = 6

/**
 * Rollout cutoff: only clinic members who joined on/after this instant
 * are auto-shown the tour. Members who joined earlier keep their
 * existing experience (they may still replay from Profile).
 * Confirmed at the v1.1.0 release (2026-12-15): the cohort is
 * members joining on/after release day; everyone who joined earlier
 * keeps their existing experience and is never auto-shown the tour.
 */
export const ONBOARDING_CUTOFF = "2026-12-15T00:00:00Z"

/** Landing surfaces from which an eligible user is sent to `/welcome`. */
export const ONBOARDING_LANDING_PATHS: readonly string[] = [
  "/today",
  "/patients",
  "/calendar",
  "/overview",
]

export function sanitizeOnboardingStep(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 0
  return Math.min(ONBOARDING_MAX_STEP, Math.max(0, Math.floor(raw)))
}

/**
 * Validate an untrusted parsed marker. Returns only `{status, step}` —
 * extra fields are dropped — or `null` when the shape is not a marker
 * this build understands.
 */
export function sanitizeOnboardingState(raw: unknown): OnboardingState | null {
  if (!raw || typeof raw !== "object") return null
  const record = raw as Record<string, unknown>
  if (record.status !== "in_progress" && record.status !== "done") return null
  return { status: record.status, step: sanitizeOnboardingStep(record.step) }
}

export interface OnboardingEligibilityInput {
  /** Stored marker, or `null` when the user has none on this device. */
  state: OnboardingState | null
  /** True when the sessionStorage just-accepted flag matched this user. */
  justAccepted: boolean
  /** `staff.joined_at` for this user, when known. */
  joinedAt?: string | null
  /** Injectable cutoff for deterministic tests. */
  cutoff?: string
}

/**
 * Auto-eligibility (strategist contract):
 * `(no marker OR in_progress) AND (justAccepted OR joined_at >= cutoff)`.
 * A `done` marker never auto-shows again on this device. Unknown or
 * unparseable join dates fail closed.
 */
export function isAutoEligibleForOnboarding(input: OnboardingEligibilityInput): boolean {
  if (input.state?.status === "done") return false
  if (input.justAccepted) return true
  if (!input.joinedAt) return false
  const joined = Date.parse(input.joinedAt)
  const cutoff = Date.parse(input.cutoff ?? ONBOARDING_CUTOFF)
  if (Number.isNaN(joined) || Number.isNaN(cutoff)) return false
  return joined >= cutoff
}
