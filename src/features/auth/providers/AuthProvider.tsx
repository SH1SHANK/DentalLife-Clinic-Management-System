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

    function publish(next: AuthState) {
      current = next
      setState(next)
    }

    function invalidate() {
      window.clearTimeout(timer)
      return ++generation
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
        } catch {
          // Fail closed and let the user retry an unavailable access check.
        }
        if (disposed || id !== generation) return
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
        invalidate()
        session = null
        recorded = false
        publish({ status: "signed_out" })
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

    function onFocus() {
      if (current.status !== "initializing") void refreshAccess()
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
    return () => {
      disposed = true
      invalidate()
      unsubscribe()
      window.removeEventListener("focus", onFocus)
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
