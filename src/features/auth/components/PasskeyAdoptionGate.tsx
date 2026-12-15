import * as React from "react"
import { useNavigate } from "react-router"
import { getCriticalOperationState } from "@/shared/lib/critical-operations"
import {
  clearGoogleSignInIntent,
  consumeGoogleSignInIntent,
  isPasskeySupported,
  listPasskeys,
} from "../api/auth"
import {
  recordPasskeyCompleted,
  shouldPromptPasskey,
} from "../api/passkey-adoption"
import { PasskeyAdoptionModal } from "./PasskeyAdoptionModal"

/**
 * Post-Google passkey adoption gate. Mounted (lazily, keyed by user)
 * only in the auth `ready` branch next to OnboardingGate, so it can
 * never appear during initialization, recovery, blocked, or
 * suspended states. Presents at most once per mount, only when ALL
 * hold: fresh Google sign-in intent (sessionStorage, consumed
 * once), passkeys supported, credential list resolves to zero,
 * prompt policy allows, not on /welcome (onboarding owns that
 * surface — including the passkey scene), no critical operation
 * running, and no return-to owning this sign-in episode. Every
 * failure path fails quietly: Settings remains the discoverable
 * route. The intent is a UX hint only — it grants nothing.
 */

const LANDING_SURFACES = new Set(["/today", "/patients", "/calendar", "/overview"])
const EVALUATE_DELAY_MS = 800
const CRITICAL_RETRY_MS = 1000
const CRITICAL_MAX_WAIT_MS = 30_000

export function PasskeyAdoptionGate({
  userId,
  skipThisMount = false,
}: {
  userId: string
  skipThisMount?: boolean
}) {
  const [open, setOpen] = React.useState(false)
  const evaluatedRef = React.useRef(false)
  const navigate = useNavigate()

  React.useEffect(() => {
    if (skipThisMount || evaluatedRef.current) return
    let cancelled = false
    let timer: number | undefined
    const startedAt = Date.now()

    const schedule = (delay: number) => {
      timer = window.setTimeout(() => void evaluate(), delay)
    }

    const evaluate = async () => {
      if (cancelled || evaluatedRef.current) return
      const pathname = window.location.pathname
      // Onboarding (incl. its own passkey scene) or a non-landing
      // deep link owns the surface — never compete with either.
      // Terminal here: clear the intent so it cannot leak into a
      // later episode in this tab.
      if (pathname === "/welcome" || !LANDING_SURFACES.has(pathname)) {
        clearGoogleSignInIntent()
        evaluatedRef.current = true
        return
      }
      const critical = getCriticalOperationState()
      if (critical.localCount + critical.peerCount > 0) {
        if (Date.now() - startedAt < CRITICAL_MAX_WAIT_MS) {
          schedule(CRITICAL_RETRY_MS)
        } else {
          clearGoogleSignInIntent()
          evaluatedRef.current = true
        }
        return
      }
      if (!isPasskeySupported()) {
        clearGoogleSignInIntent()
        evaluatedRef.current = true
        return
      }
      let count: number
      try {
        count = (await listPasskeys()).length
      } catch {
        // Fail quietly: a failed list proves nothing about
        // registered passkeys, so never prompt from it.
        clearGoogleSignInIntent()
        evaluatedRef.current = true
        return
      }
      if (cancelled || evaluatedRef.current) return
      // Re-check invariants after the await: the user may have
      // navigated or started clinical work while the list loaded.
      const pathnameAfter = window.location.pathname
      if (pathnameAfter === "/welcome" || !LANDING_SURFACES.has(pathnameAfter)) {
        clearGoogleSignInIntent()
        evaluatedRef.current = true
        return
      }
      const criticalAfter = getCriticalOperationState()
      if (criticalAfter.localCount + criticalAfter.peerCount > 0) {
        if (Date.now() - startedAt < CRITICAL_MAX_WAIT_MS) {
          schedule(CRITICAL_RETRY_MS)
        } else {
          clearGoogleSignInIntent()
          evaluatedRef.current = true
        }
        return
      }
      if (count > 0) {
        recordPasskeyCompleted(userId)
        clearGoogleSignInIntent()
        evaluatedRef.current = true
        return
      }
      if (!shouldPromptPasskey(userId)) {
        clearGoogleSignInIntent()
        evaluatedRef.current = true
        return
      }
      // Consume the intent only at the moment of presentation.
      if (!consumeGoogleSignInIntent()) {
        evaluatedRef.current = true
        return
      }
      evaluatedRef.current = true
      setOpen(true)
    }

    schedule(EVALUATE_DELAY_MS)
    return () => {
      cancelled = true
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [userId, skipThisMount])

  if (!open) return null
  return (
    <PasskeyAdoptionModal
      open={open}
      onOpenChange={(next) => {
        if (!next) setOpen(false)
      }}
      userId={userId}
      onCompleted={() => setOpen(false)}
      onDismissed={() => setOpen(false)}
      onManage={() => {
        setOpen(false)
        void navigate("/profile?tab=security")
      }}
    />
  )
}
