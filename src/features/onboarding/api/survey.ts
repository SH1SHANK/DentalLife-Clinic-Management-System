import { displayPostHogSurvey } from "@/infrastructure/posthog"

/**
 * PostHog survey: "Onboarding satisfaction" (rating-only, no free
 * text — see docs/POSTHOG.md Phase 6). Displayed manually at tour
 * completion (never auto-shown during clinical work), at most once
 * per device. The marker is a constant device key — it must not
 * embed a staff user id on shared clinic devices — and it is set
 * only after a confirmed display, so a blocked/failed attempt does
 * not burn the user's one chance.
 */
export const ONBOARDING_SURVEY_ID = "01a27ad8-fc0f-0000-fda7-e2ad7fac856c"

const SHOWN_KEY = "dentallife:survey:onboarding:seen"

export function maybeDisplayOnboardingSurvey(
  userId: string | null | undefined,
): void {
  if (!userId) return
  try {
    if (window.localStorage.getItem(SHOWN_KEY)) return
  } catch {
    return
  }
  void displayPostHogSurvey(ONBOARDING_SURVEY_ID).then(
    (shown) => {
      if (!shown) return
      try {
        window.localStorage.setItem(SHOWN_KEY, "1")
      } catch {
        // Survey already displayed; marker persistence is best-effort.
      }
    },
    () => undefined,
  )
}
