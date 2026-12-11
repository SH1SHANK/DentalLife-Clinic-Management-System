import * as React from "react"
import { isSupabaseConfigured } from "../../../shared/config/env.ts"
import {
  recordLoginActivity,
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
import { isClinicRole } from "../model/capabilities.ts"
import { AuthContext, type AuthContextValue } from "./auth-context.ts"

function toActiveAccess(access: ClinicAccessState): ActiveAccess | null {
  if (
    access.member_status !== "active" ||
    !isClinicRole(access.role) ||
    !access.clinic_id
  ) {
    return null
  }
  return {
    clinicId: access.clinic_id,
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
    let recorded = false
    let lastAccessResolvedAt = 0
    // Membership is re-verified on focus/visibility-return only when the
    // last successful resolution is older than this — routine focus must not
    // hammer the RPC (Phase 11.8 §17), while deactivation/role changes are
    // picked up promptly on resume.
    //
    // Actual authorization-freshness guarantee (corrected Phase 11.10 §16 —
    // the 11.9 report's "~60s bound" overstated this): re-verification is
    // *event-triggered*, not timer-bound. After revocation/deactivation,
    // already-rendered or cached clinical data in an open tab remains
    // visible until the next focus/visibility return after the freshness
    // window expires (then the identity fence clears it within one RPC),
    // while backend RLS denies every new data request immediately. A tab
    // that is never blurred/backgrounded again can therefore exceed 60s;
    // that residual is inherent to client caching and is documented rather
    // than claimed away.
    const FOCUS_RESOLVE_STALE_MS = 60_000

    function publish(next: AuthState) {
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
        recorded = false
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
        publish({ status: "initializing" })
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
          publish({
            status: "ready",
            userId: next.user.id,
            access: { ...active, email: active.email ?? email },
          })
          if (!recorded) {
            recorded = true
            void recordLoginActivity(next.access_token).catch(() => undefined)
          }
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
        // the expiry; never downgrade that to a bare signed_out.
        const alreadyExpired =
          current.status === "signed_out" && current.reason === "expired"
        invalidate()
        session = null
        recorded = false
        publish(
          (hadSession || alreadyExpired) && !signingOut
            ? { status: "signed_out", reason: "expired" }
            : { status: "signed_out" },
        )
        return
      }
      if (signingOut) return

      const sameUser = session?.user.id === next.user.id
      const sameToken = session?.access_token === next.access_token
      if (!sameUser) recorded = false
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
        // Ordinary credential rotation: identity and authorization are
        // unchanged, so neither a membership re-resolution nor a query
        // cache clear is warranted (Phase 11.8 §4).
        session = next
        return
      }
      if (sameUser && (event === "USER_UPDATED" || sameToken)) {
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
      if (!session || signingOut) return
      if (event.newValue === null) {
        invalidate()
        session = null
        recorded = false
        publish({ status: "signed_out", reason: "expired" })
        return
      }
      const incomingUserId = userIdFromStorageValue(event.newValue)
      if (incomingUserId && incomingUserId !== session.user.id) {
        invalidate()
        recorded = false
        publish({ status: "initializing" })
        // The SDK's own storage sync (where present) will deliver the new
        // session event; generation fencing discards anything stale.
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
          if (disposed || generation !== id) return
          session = null
          recorded = false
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
    return () => {
      disposed = true
      invalidate()
      unsubscribe()
      window.removeEventListener("focus", onFocus)
      document.removeEventListener("visibilitychange", onVisibilityChange)
      window.removeEventListener("storage", onStorage)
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
