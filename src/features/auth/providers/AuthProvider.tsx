import * as React from "react"
import posthog from "posthog-js"
import { isSupabaseConfigured } from "../../../shared/config/env.ts"
import {
  resolveClinicAccess,
  signOutAuth,
  subscribeAuthState,
} from "../api/auth.ts"
import type {
  ActiveAccess,
  AuthSession,
  AuthState,
  BlockedAccessReason,
  ClinicAccessState,
} from "../api/types.ts"
import { classifyError } from "../../../shared/lib/errors.ts"
import { isHapticsEnabled, setHapticsEnabled } from "../../../shared/lib/haptics.ts"
import { isClinicRole } from "../model/capabilities.ts"
import { AuthContext, type AuthContextValue } from "./auth-context.ts"

function toActiveAccess(access: ClinicAccessState): ActiveAccess | null {
  if (
    access.member_status !== "active" ||
    !isClinicRole(access.role)
  ) {
    return null
  }
  return {
    role: access.role,
    fullName: access.full_name,
    email: access.email,
    designation: access.designation,
  }
}

function blockedReason(access: ClinicAccessState | null): BlockedAccessReason {
  if (access?.member_status === "deactivated") return "deactivated"
  if (access?.access_request_status === "pending") return "pending"
  if (access?.access_request_status === "rejected") return "rejected"
  return "unauthorized"
}

// PostHog is only initialized when a token is configured (see main.tsx), so
// every call is guarded by `__loaded`. The distinct id is the Supabase user id;
// email/name/role are person properties, never event properties.
let identifiedUserId: string | null = null

function identifyPostHogUser(userId: string, access: ActiveAccess) {
  if (!posthog.__loaded || identifiedUserId === userId) return
  if (identifiedUserId) posthog.reset()
  posthog.identify(userId, {
    ...(access.email ? { email: access.email } : {}),
    ...(access.fullName ? { name: access.fullName } : {}),
    role: access.role,
  })
  identifiedUserId = userId
}

function resetPostHogUser() {
  if (!identifiedUserId) return
  identifiedUserId = null
  if (posthog.__loaded) posthog.reset()
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<AuthState>(() =>
    isSupabaseConfigured ? { status: "initializing" } : { status: "signed_out" }
  )
  const actions = React.useRef<Omit<AuthContextValue, "state"> | null>(null)

  React.useEffect(() => {
    if (!isSupabaseConfigured) return

    let disposed = false
    let generation = 0
    let timer: number | undefined
    let session: AuthSession | null = null
    let current: AuthState = { status: "initializing" }
    let sawEvent = false
    let signingOut = false
    let lastAccessResolvedAt = 0
    // Last identity that reached `ready` in this tab. Retained across an
    // "expired" sign-out so a same-user reauthentication can resume without
    // flashing `initializing` (which would unmount a suspended workspace);
    // cleared whenever authorization is withdrawn for any other reason.
    let lastReadyUserId: string | null = null
    // RLS applies immediately. Recheck the visible workspace on resume.
    const FOCUS_RESOLVE_STALE_MS = 60_000

    function publish(next: AuthState) {
      if (next.status === "ready") {
        lastReadyUserId = next.userId
        identifyPostHogUser(next.userId, next.access)
      } else if (
        next.status === "blocked" ||
        next.status === "recovery" ||
        (next.status === "signed_out" && next.reason !== "expired")
      ) {
        lastReadyUserId = null
        resetPostHogUser()
      }
      current = next
      setState(next)
    }

    function invalidate() {
      window.clearTimeout(timer)
      return ++generation
    }

    /**
     * Authorization could not be verified (network/backend/401).
     * - 401: the session itself is invalid -> signed_out(expired).
     * - Already authorized in this tab: stay ready. Backend RLS still
     *   enforces on every data request, and kicking the user to a misleading
     *   "unauthorized" screen during a transient outage was a source of the
     *   intermittent redirect reports. The connectivity banner communicates
     *   degradation.
     * - No prior authorization: fail closed to a blocked screen that says
     *   verification (not membership) failed, with a retry action.
     */
    function handleAccessResolutionFailure(error: unknown, next: AuthSession) {
      const email = next.user.email ?? null
      const classified = classifyError(error)
      lastAccessResolvedAt = Date.now()
      if (classified.kind === "auth") {
        session = null
        publish({ status: "signed_out", reason: "expired" })
        return
      }
      if (current.status === "ready" && current.userId === next.user.id) {
        return
      }
      publish({
        status: "blocked",
        reason:
          classified.kind === "backend-unavailable" ||
          classified.kind === "offline" ||
          classified.kind === "timeout"
            ? "unavailable"
            : "verification_failed",
        email,
        refreshing: false,
      })
    }

    function resolve(next: AuthSession, defer = false): Promise<void> {
      const id = invalidate()
      const email = next.user.email ?? null
      if (current.status === "blocked" && session?.user.id === next.user.id) {
        publish({ ...current, refreshing: true })
      } else if (current.status !== "ready" || current.userId !== next.user.id) {
        // Same-user reauthentication after an expiry: stay in
        // signed_out(expired) instead of flashing `initializing`, so a
        // suspended workspace (route guard) is not unmounted before the
        // resumed identity is known. A different user still goes through
        // `initializing`, withdrawing the previous workspace immediately.
        const resumingExpiredSession =
          current.status === "signed_out" &&
          current.reason === "expired" &&
          lastReadyUserId === next.user.id
        if (!resumingExpiredSession) publish({ status: "initializing" })
      }

      async function load() {
        let access: ClinicAccessState | null = null
        try {
          access = await resolveClinicAccess(next)
        } catch (error) {
          if (disposed || id !== generation) return
          handleAccessResolutionFailure(error, next)
          return
        }
        if (disposed || id !== generation) return
        lastAccessResolvedAt = Date.now()
        const active = access && toActiveAccess(access)
        if (active) {
          if (typeof access.haptics_enabled === "boolean" && access.haptics_enabled !== isHapticsEnabled()) {
            setHapticsEnabled(access.haptics_enabled)
          }
          publish({
            status: "ready",
            userId: next.user.id,
            access: { ...active, email: active.email ?? email },
          })
        } else {
          publish({
            status: "blocked",
            reason: blockedReason(access),
            email,
            refreshing: false,
          })
        }
      }

      // Supabase can emit the event with its auth lock held.
      if (defer) {
        timer = window.setTimeout(() => void load(), 0)
        return Promise.resolve()
      }
      return load()
    }

    const unsubscribe = subscribeAuthState((event, next) => {
      if (disposed || (event === "INITIAL_SESSION" && sawEvent)) return
      sawEvent = true
      if (event === "SIGNED_OUT" || !next) {
        const hadSession = session !== null
        // A preceding storage-fence transition may already have explained
        // the ending (expired, or signed out in another tab); never
        // downgrade that explanation to a bare signed_out.
        const explainedReason =
          current.status === "signed_out" ? current.reason : undefined
        invalidate()
        session = null
        publish(
          (hadSession || explainedReason) && !signingOut
            ? { status: "signed_out", reason: explainedReason ?? "expired" }
            : { status: "signed_out" },
        )
        return
      }
      if (signingOut) return

      const sameUser = session?.user.id === next.user.id
      const sameToken = session?.access_token === next.access_token
      if (event === "PASSWORD_RECOVERY") {
        invalidate()
        session = next
        publish({ status: "recovery", email: next.user.email ?? null })
        return
      }
      if (sameUser && current.status === "recovery") {
        session = next
        return
      }
      if (sameUser && event === "TOKEN_REFRESHED") {
        // Credential rotation for the same identity. While the resolved
        // membership is fresh, only the stored session rotates (no RPC
        // churn). Once the resolution is stale (the normal hourly token
        // refresh always is), re-resolve membership so deactivation or
        // role changes take effect without waiting for a focus event.
        // The backend remains authoritative throughout: RLS denies a
        // deactivated user's queries immediately, cached or not.
        session = next
        if (Date.now() - lastAccessResolvedAt >= FOCUS_RESOLVE_STALE_MS) {
          void resolve(next, true)
        }
        return
      }
      if (sameUser && session?.user.email === next.user.email && (event === "USER_UPDATED" || sameToken)) {
        session = next
        return
      }
      void resolve(next, true)
      session = next
    })

    async function refreshAccess() {
      if (!session || signingOut || current.status === "recovery") return
      await resolve(session)
    }

    /**
     * Cross-tab session fence (Phase 11.8 §3): Supabase's storage sync does
     * not reliably fan sign-out/account-switch events out to every open tab
     * in this build — verified by E2E (editing tab kept rendering the
     * workspace after another tab signed out). The `storage` event fires
     * in *other* tabs exactly when the shared token entry is removed or
     * replaced, so fence on it directly: removal = session ended here too;
     * replacement by a different user = identity switch, re-resolve from
     * the initializing state rather than trusting stale authorization.
     */
    function parseStoredSession(value: string | null): AuthSession | null {
      if (!value) return null
      try {
        const parsed: unknown = JSON.parse(value)
        const record = Array.isArray(parsed)
          ? (parsed[0] as Record<string, unknown> | undefined)
          : (parsed as Record<string, unknown>)
        const user = record?.user as Record<string, unknown> | undefined
        if (typeof record?.access_token !== "string" || typeof user?.id !== "string") return null
        return record as unknown as AuthSession
      } catch {
        return null
      }
    }

    function userIdFromStorageValue(value: string | null): string | null {
      if (!value) return null
      try {
        const parsed: unknown = JSON.parse(value)
        const record = Array.isArray(parsed)
          ? (parsed[0] as Record<string, unknown> | undefined)
          : (parsed as Record<string, unknown>)
        const user = record?.user as Record<string, unknown> | undefined
        return typeof user?.id === "string" ? user.id : null
      } catch {
        return null
      }
    }

    function onStorage(event: StorageEvent) {
      if (!event.key || !event.key.includes("auth-token")) return
      if (signingOut) return
      if (!session) {
        // No live session here (e.g. this tab already expired and its
        // workspace may be suspended): a token removal in another tab is
        // still an explicit sign-out elsewhere — end any suspension
        // instead of leaving the previous workspace mounted.
        if (
          event.newValue === null &&
          current.status === "signed_out" &&
          current.reason === "expired"
        ) {
          invalidate()
          publish({ status: "signed_out", reason: "signed_out_elsewhere" })
        }
        return
      }
      if (event.newValue === null) {
        // The shared token was removed in another tab: that tab signed
        // out (or its session ended). This is NOT a local expiry — publish
        // the distinct reason so this tab's workspace is destroyed rather
        // than suspended for reauthentication.
        invalidate()
        session = null
        publish({ status: "signed_out", reason: "signed_out_elsewhere" })
        return
      }
      const incomingUserId = userIdFromStorageValue(event.newValue)
      if (incomingUserId && incomingUserId !== session.user.id) {
        // Resolve the incoming session OURSELVES from the storage value
        // instead of waiting for SDK sync this codebase already knows is
        // unreliable — waiting strands the tab in `initializing` forever
        // (focus recheck also early-returns while initializing).
        const parsed = parseStoredSession(event.newValue)
        invalidate()
        if (parsed && parsed.user.id === incomingUserId) {
          session = parsed
          publish({ status: "initializing" })
          void resolve(parsed, true)
        } else {
          publish({ status: "initializing" })
        }
      }
    }

    function onFocus() {
      if (current.status === "initializing" || current.status === "recovery") return
      if (Date.now() - lastAccessResolvedAt < FOCUS_RESOLVE_STALE_MS) return
      void refreshAccess()
    }

    function onVisibilityChange() {
      if (document.visibilityState === "visible") onFocus()
    }

    // Back/forward cache restores can resurrect a stale authenticated
    // view after sign-out in another tab; re-validate on restore.
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) onFocus()
    }

    actions.current = {
      refreshAccess,
      async completeRecovery() {
        if (session && current.status === "recovery") await resolve(session)
      },
      async signOut() {
        if (signingOut) return
        signingOut = true
        const previous = current
        const id = invalidate()
        publish({ status: "initializing" })
        try {
          await signOutAuth()
          // Captured before the signed_out publish below resets the PostHog identity.
          if (previous.status === "ready" && posthog.__loaded) posthog.capture("user_signed_out")
          if (disposed || generation !== id) return
          session = null
          publish({ status: "signed_out" })
        } catch (error) {
          if (!disposed && id === generation) {
            if (previous.status === "recovery") publish(previous)
            else if (session) void resolve(session)
            else publish({ status: "signed_out" })
          }
          throw error
        } finally {
          signingOut = false
        }
      },
    }
    window.addEventListener("focus", onFocus)
    document.addEventListener("visibilitychange", onVisibilityChange)
    window.addEventListener("storage", onStorage)
    window.addEventListener("pageshow", onPageShow)
    return () => {
      disposed = true
      invalidate()
      unsubscribe()
      window.removeEventListener("focus", onFocus)
      document.removeEventListener("visibilitychange", onVisibilityChange)
      window.removeEventListener("storage", onStorage)
      window.removeEventListener("pageshow", onPageShow)
      actions.current = null
    }
  }, [])

  const signOut = React.useCallback(async () => {
    await actions.current?.signOut()
  }, [])
  const refreshAccess = React.useCallback(async () => {
    await actions.current?.refreshAccess()
  }, [])
  const completeRecovery = React.useCallback(async () => {
    await actions.current?.completeRecovery()
  }, [])

  const value = React.useMemo(
    () => ({ state, signOut, refreshAccess, completeRecovery }),
    [state, signOut, refreshAccess, completeRecovery]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
