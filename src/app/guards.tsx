import { Suspense } from "react"
import { Link, Outlet, useLocation } from "react-router"
import {
  AccessStatusScreen,
  authCallbackError,
  LoginCard,
  useAuth,
  type Capability,
} from "@/features/auth"
import { HomePage } from "@/features/public"
import { notifyError } from "@/shared/lib/toast"
import { Button } from "@/shared/ui/primitives/button"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { useDelayedFlag } from "@/shared/lib/useDelayedFlag"

export function FullPageLoading() {
  const show = useDelayedFlag()
  if (!show) {
    return <div className="min-h-dvh bg-background" aria-hidden="true" />
  }
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background">
      <div className="flex items-center gap-3 text-sm font-medium text-muted-foreground">
        <Spinner aria-hidden="true" />
        <span>Loading DentalLife...</span>
      </div>
    </div>
  )
}

export function RequireAuthentication() {
  const { state, signOut, refreshAccess, completeRecovery } = useAuth()
  const { pathname } = useLocation()

  switch (state.status) {
    case "initializing":
      return <FullPageLoading />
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
      if (pathname === "/" && !notice) {
        return (
          <Suspense fallback={<FullPageLoading />}>
            <HomePage />
          </Suspense>
        )
      }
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
      <div className="w-full max-w-md rounded-lg border border-gray-200 bg-white p-6 text-center shadow-xs">
        <h1 className="font-heading text-lg font-semibold text-gray-900">
          Access restricted
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-gray-500">
          Your role doesn't include this area. If you need access, contact
          the clinic administrator.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {can("dashboard.view") && (
            <Button asChild>
              <Link to="/">Overview</Link>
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
  return (
    <div className="flex min-h-64 items-center justify-center p-6">
      <div className="w-full max-w-md rounded-lg border border-gray-200 bg-white p-6 text-center shadow-xs">
        <h1 className="font-heading text-lg font-semibold text-gray-900">
          Page not found
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-gray-500">
          That page doesn't exist in DentalLife. Your saved work is unaffected.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {can("patients.view") && (
            <Button asChild>
              <Link to="/patients">Patients</Link>
            </Button>
          )}
          {can("dashboard.view") && (
            <Button variant="outline" asChild>
              <Link to="/">Overview</Link>
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
