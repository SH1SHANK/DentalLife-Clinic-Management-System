import { captureTelemetry } from "@/infrastructure/posthog"
import { getOnboardingState } from "./onboarding-state.ts"

const FIRST_ACTION_KEY_PREFIX = "dentallife:onboarding:first-action:"

export type FirstWorkspaceAction = "book" | "reschedule" | "visit" | "palette"

/**
 * Fires `first_workspace_action_completed` exactly once per user,
 * after onboarding completion, on their first key workspace action.
 * The marker is device-local like the rest of onboarding state and
 * carries only the action enum — never clinical data. Lives in the
 * API layer because only feature APIs may import infrastructure
 * (arch:check); pages call it via the feature index.
 */
export function fireFirstWorkspaceAction(
  userId: string | null | undefined,
  action: FirstWorkspaceAction,
): void {
  if (!userId) return
  try {
    const key = FIRST_ACTION_KEY_PREFIX + userId
    if (window.localStorage.getItem(key)) return
    if (getOnboardingState(userId)?.status !== "done") return
    window.localStorage.setItem(key, action)
  } catch {
    return
  }
  void captureTelemetry("first_workspace_action_completed", { action })
}
