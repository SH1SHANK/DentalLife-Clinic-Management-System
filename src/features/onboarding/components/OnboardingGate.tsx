import * as React from "react"
import { Navigate, useLocation } from "react-router"
import { useAuth } from "@/features/auth"
import { getCriticalOperationState, useCriticalOperationState } from "@/shared/lib/critical-operations"
import {
  consumeOnboardingJustAccepted,
  getJoinedAt,
  getOnboardingState,
  isAutoEligibleForOnboarding,
} from "../api/onboarding-state.ts"
import { ONBOARDING_LANDING_PATHS } from "../model/onboarding.ts"

const LANDING_PATHS: ReadonlySet<string> = new Set(ONBOARDING_LANDING_PATHS)

/**
 * First-run tour gate, rendered by `RequireAuthentication` in its
 * `ready` branch only (blocked / recovery / signed_out / suspended
 * never reach it).
 *
 * Redirects an auto-eligible, not-done user to `/welcome` — but only
 * from exact landing surfaces, so deep links never redirect and
 * `/welcome` itself cannot loop. Evaluation is deferred while any
 * critical operation is active in this tab, and skipped for the whole
 * sign-in episode (`skipThisMount`, latched by the guard) when a
 * post-sign-in return-to navigation was pending, so the tour never
 * fights that navigation.
 */
export function OnboardingGate({ skipThisMount = false }: { skipThisMount?: boolean }) {
  const { userId } = useAuth()
  const { pathname } = useLocation()
  const criticalOps = useCriticalOperationState()
  const isLandingSurface = LANDING_PATHS.has(pathname)

  // Latch a pending return-to for this mount: the guard clears its own
  // signal once the return-to is consumed, which must not re-arm us.
  const [skipLatched, setSkipLatched] = React.useState(false)
  if (skipThisMount && !skipLatched) {
    setSkipLatched(true)
  }

  const [decision, setDecision] = React.useState<"pending" | "redirect" | "none">("pending")
  // One eligibility decision per user per landing visit; reset when the
  // user leaves the landing surfaces (e.g. into /welcome and back) so a
  // completed tour is re-read from storage instead of looping.
  const evaluatedForRef = React.useRef<string | null>(null)

  React.useEffect(() => {
    if (!isLandingSurface) {
      evaluatedForRef.current = null
      if (decision !== "pending") setDecision("pending")
    }
  }, [isLandingSurface, decision])

  React.useEffect(() => {
    if (!userId || skipLatched || !isLandingSurface) return
    if (evaluatedForRef.current === userId) return
    // Deferred while critical work is active; re-runs when the count
    // drops to zero via the subscription above.
    if (criticalOps.localCount > 0) return
    if (getCriticalOperationState().localCount > 0) return
    evaluatedForRef.current = userId
    let cancelled = false
    void (async () => {
      const state = getOnboardingState(userId)
      // Consumed on read (also when `done`): the flag fires at most once.
      const justAccepted = consumeOnboardingJustAccepted(userId)
      const joinedAt = justAccepted ? null : await getJoinedAt(userId).catch(() => null)
      if (cancelled) return
      const eligible = isAutoEligibleForOnboarding({ state, justAccepted, joinedAt })
      setDecision(eligible ? "redirect" : "none")
    })()
    return () => {
      cancelled = true
    }
  }, [userId, skipLatched, isLandingSurface, criticalOps.localCount])

  if (decision !== "redirect" || !isLandingSurface || skipLatched) return null
  // Re-read synchronously: a tour completed since the decision (Skip on
  // /welcome writes `done` before navigating back) must not bounce.
  if (userId && getOnboardingState(userId)?.status === "done") return null
  return <Navigate to="/welcome" replace />
}
