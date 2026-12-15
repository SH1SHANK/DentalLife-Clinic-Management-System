import { displayPostHogSurvey } from "@/infrastructure/posthog"

/**
 * PostHog survey: "Onboarding satisfaction" (rating-only, no free
 * text — see docs/POSTHOG.md Phase 6). Displayed manually at tour
 * completion (never auto-shown during clinical work), at most once
 * per user per device.
 */
export const ONBOARDING_SURVEY_ID = "01a27ad8-fc0f-0000-fda7-e2ad7fac856c"

const SHOWN_KEY_PREFIX = "dentallife:survey:onboarding:"

export function maybeDisplayOnboardingSurvey(
  userId: string | null | undefined,
): void {
  if (!userId) return
  try {
    const key = SHOWN_KEY_PREFIX + userId
    if (window.localStorage.getItem(key)) return
    window.localStorage.setItem(key, "1")
  } catch {
    return
  }
  void displayPostHogSurvey(ONBOARDING_SURVEY_ID)
}
