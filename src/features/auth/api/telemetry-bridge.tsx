import { useEffect, useRef } from "react"
import { resetTelemetryIdentity } from "@/infrastructure/posthog"
import { clearGoogleSignInIntent } from "./auth.ts"
import { useAuth } from "../providers/auth-context.ts"

/**
 * Rotates the anonymous telemetry identity whenever the signed-in
 * identity is lost or switched (sign-out, deactivation/blocked,
 * account change), so no prior-user context can leak across
 * identities. Same-user reauthentication (session suspension
 * resume) deliberately does not reset.
 *
 * Lives in api/ because architecture rules only authorize
 * infrastructure imports from infrastructure and feature API
 * modules (arch:check); exported via the feature index for App.tsx.
 */
export function AuthTelemetryBridge() {
  const { state, userId } = useAuth()
  const prev = useRef<{ status: string; userId: string | null }>({
    status: "initializing",
    userId: null,
  })
  useEffect(() => {
    const previous = prev.current
    const identityLost =
      (previous.status === "ready" && userId !== previous.userId) ||
      state.status === "signed_out" ||
      state.status === "blocked"
    if (identityLost) {
      // The Google intent is single-episode: clear it on every
      // identity-loss transition, even from `initializing`.
      clearGoogleSignInIntent()
      if (previous.userId !== null || previous.status === "ready") {
        void resetTelemetryIdentity()
      }
    }
    prev.current = { status: state.status, userId }
  }, [state.status, userId])
  return null
}
