import { useEffect, useRef } from "react"
import { Link, Outlet, useLocation, useNavigate } from "react-router"
import {
  AccessStatusScreen,
  authCallbackError,
  captureReturnTo,
  consumeReturnTo,
  LoginCard,
  useAuth,
  type Capability,
} from "@/features/auth"
import { notifyError } from "@/shared/lib/toast"
import { Button } from "@/shared/ui/primitives/button"
import { LoadingState } from "@/shared/ui/composites/loading-state"
import { ErrorPage } from "@/shared/ui/composites/error-page"
import { classifyError } from "@/shared/lib/error-kind"

export function FullPageLoading({ label = "Loading DentalLife…" }: { label?: string }) {
  return <LoadingState variant="page" label={label} />
}

/**
 * Static shell-shaped skeleton shown while the first access check is in
 * flight — a returning user's check almost always succeeds, so mirror
 * the app frame instead of a bare spinner. Decorative only.
 */
function ShellSkeleton() {
  return (
    <div aria-hidden="true" className="flex h-dvh">
      <div className="hidden w-60 shrink-0 flex-col gap-3 border-r border-border bg-surface p-4 md:flex">
        <div className="flex items-center gap-3">
          <div className="size-8 rounded-md bg-muted motion-safe:animate-pulse" />
          <div className="h-4 w-28 rounded bg-muted motion-safe:animate-pulse" />
        </div>
        <div className="mt-2 flex flex-col gap-2">
          {["w-24", "w-32", "w-20", "w-28", "w-24"].map((w) => (
            <div key={w} className={`h-9 ${w} rounded-md bg-muted/70 motion-safe:animate-pulse`} />
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 sm:p-6">
        <div className="h-12 rounded-lg bg-muted/70 motion-safe:animate-pulse" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {["a", "b", "c", "d"].map((k) => (
            <div key={k} className="h-28 rounded-xl bg-muted/60 motion-safe:animate-pulse" />
          ))}
        </div>
        <div className="h-40 rounded-xl bg-muted/50 motion-safe:animate-pulse" />
      </div>
      <span className="sr-only" role="status">Checking your clinic access…</span>
    </div>
  )
}

export function RequireAuthentication() {
  const { state, signOut, refreshAccess, completeRecovery } = useAuth()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()

  // Remember the deep path a signed-out visitor was headed to, then
  // return there after sign-in (Google OAuth lands on the configured
  // landing page; password sign-in usually already sits on the path).
  const capturedReturnToRef = useRef(false)
  useEffect(() => {
    if (state.status === "signed_out") {
      if (captureReturnTo(pathname + search)) {
        capturedReturnToRef.current = true
      }
    }
  }, [state.status, pathname, search])
  useEffect(() => {
    if (state.status !== "ready") return
    const ret = consumeReturnTo()
    // Only honour a value captured during this mount's signed-out
    // episode; a stale entry from an earlier load must never pull a
    // fresh deep-link navigation back to the landing page.
    if (ret && capturedReturnToRef.current && ret !== pathname + search) {
      navigate(ret, { replace: true })
    }
    // Consume-once via storage clear; pathname intentionally excluded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status])

  switch (state.status) {
    case "initializing":
      return <ShellSkeleton />
    case "recovery":
      return (
        <LoginCard
          key="recovery"
          initialMode="update_password"
          onPasswordUpdated={() => void completeRecovery()}
        />
      )
    case "signed_out": {
      // Explain *why* the sign-in form is here: an expired session or an
      // invalid/expired email link must never look like a bare redirect.
      const notice =
        state.reason === "expired"
          ? "Your session expired. Sign in again to continue — unsaved changes from the previous screen were not saved."
          : authCallbackError
            ? "That link has expired or is invalid. Request a new link below, or sign in if you already have an account."
            : null
      return pathname === "/request-access" ? (
        <LoginCard key="request-access" initialMode="request_access" />
      ) : (
        <LoginCard key="sign-in" notice={notice} />
      )
    }
    case "blocked":
      return (
        <AccessStatusScreen
          reason={state.reason}
          userEmail={state.email ?? undefined}
          refreshing={state.refreshing}
          onRefreshStatus={() => void refreshAccess()}
          onSignOut={() => void signOut().catch(() => notifyError("Could not sign out. Please try again."))}
        />
      )
    case "ready":
      return <Outlet key={state.userId} />
  }
}

/**
 * Capability gate (Phase 11.8 §10): a missing capability renders an explicit
 * access-restricted screen with safe recovery actions instead of a silent
 * redirect that looks like a routing accident. Frontend checks remain
 * usability controls only — the backend enforces authorization.
 */
export function RequireCapability({ capability }: { capability: Capability }) {
  const { can, signOut } = useAuth()
  if (can(capability)) return <Outlet />
  return (
    <div className="flex min-h-64 items-center justify-center p-6">
      <div className="w-full max-w-md rounded-lg border border-border bg-surface p-6 text-center shadow-xs">
        <h1 className="font-heading text-lg font-semibold text-text">
          Access restricted
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-text-muted">
          Your role doesn't include this area. If you need access, contact
          the clinic administrator.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {can("dashboard.view") && (
            <Button asChild>
              <Link to="/today">Today</Link>
            </Button>
          )}
          {can("patients.view") && (
            <Button variant="outline" asChild>
              <Link to="/patients">Patients</Link>
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={() =>
              void signOut().catch(() =>
                notifyError("Could not sign out. Please try again."),
              )
            }
          >
            Sign out
          </Button>
        </div>
      </div>
    </div>
  )
}

export function NotFoundPage() {
  const { can } = useAuth()
  const classified = classifyError({ status: 404 })
  return (
    <div className="flex min-h-64 items-center justify-center">
      <ErrorPage
        classified={classified}
        diagnostic={{ classified, route: window.location.pathname }}
        actions={
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {can("patients.view") && (
              <Button asChild>
                <Link to="/patients">Patients</Link>
              </Button>
            )}
            {can("dashboard.view") && (
              <Button variant="outline" asChild>
                <Link to="/today">Today</Link>
              </Button>
            )}
          </div>
        }
      />
    </div>
  )
}
