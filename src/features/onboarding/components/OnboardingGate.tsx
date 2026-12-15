import * as React from "react"
import { Navigate, useLocation } from "react-router"
import { useAuth } from "@/features/auth"
import { getCriticalOperationState, useCriticalOperationState } from "@/shared/lib/critical-operations"
import {
  consumeOnboardingJustAccepted,
  peekOnboardingJustAccepted,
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
 * `/welcome` itself cannot loop. A browser back/forward (popstate)
 * arrival at a landing surface latches suppression for this mount so
 * Back from /welcome is not instantly re-trapped. Evaluation is
 * deferred while any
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

  // Browser back/forward arrival latch (A4): a popstate landing on a
  // landing surface is the user navigating history, not a fresh sign-in
  // landing — redirecting would replace-trap them on /welcome. The
  // latch lives for this gate mount only (the gate is keyed by userId
  // in RequireAuthentication, so a new tab, a reload, or a user switch
  // mounts a fresh gate with no latch and resume works again). Link
  // (pushState) navigations never fire popstate and are unaffected.
  const [popstateLatched, setPopstateLatched] = React.useState(false)
  const popstateLatchedRef = React.useRef(false)
  React.useEffect(() => {
    const onPopState = () => {
      if (!LANDING_PATHS.has(window.location.pathname)) return
      popstateLatchedRef.current = true
      setPopstateLatched(true)
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [])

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
    if (!userId || skipLatched || popstateLatched || !isLandingSurface) return
    if (evaluatedForRef.current === userId) return
    // Deferred while critical work is active; re-runs when the count
    // drops to zero via the subscription above.
    if (criticalOps.localCount > 0) return
    if (getCriticalOperationState().localCount > 0) return
    let cancelled = false
    void (async () => {
      const state = getOnboardingState(userId)
      // Peek only during evaluation: the flag is consumed once a
      // decision is actually applied below, so a cancelled run
      // (StrictMode double-effect in development, unmount) cannot
      // eat it before the surviving run reads it.
      const justAccepted = peekOnboardingJustAccepted(userId)
      // M1: a `done` marker can never be eligible again — skip the
      // joined_at fetch entirely (the flag above is still consumed).
      const joinedAt =
        justAccepted || state?.status === "done"
          ? null
          : await getJoinedAt(userId).catch(() => null)
      if (cancelled || popstateLatchedRef.current) return
      // Decision is being applied: latch this landing visit and
      // consume the flag (fires at most once, also when `done`).
      evaluatedForRef.current = userId
      if (justAccepted) consumeOnboardingJustAccepted(userId)
      const eligible = isAutoEligibleForOnboarding({ state, justAccepted, joinedAt })
      setDecision(eligible ? "redirect" : "none")
    })()
    return () => {
      cancelled = true
    }
  }, [userId, skipLatched, popstateLatched, isLandingSurface, criticalOps.localCount])

  if (decision !== "redirect" || !isLandingSurface || skipLatched || popstateLatched) return null
  // Re-read synchronously: a tour completed since the decision (Skip on
  // /welcome writes `done` before navigating back) must not bounce.
  if (userId && getOnboardingState(userId)?.status === "done") return null
  return <Navigate to="/welcome" replace />
}
