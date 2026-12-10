import { Navigate, Outlet, useLocation } from "react-router"
import {
  AccessStatusScreen,
  LoginCard,
  useAuth,
  type Capability,
} from "@/features/auth"
import { notifyError } from "@/shared/lib/toast"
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
    case "signed_out":
      return pathname === "/request-access"
        ? <LoginCard key="request-access" initialMode="request_access" />
        : <LoginCard key="sign-in" />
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

export function RequireCapability({ capability }: { capability: Capability }) {
  const { can } = useAuth()
  return can(capability) ? <Outlet /> : <Navigate to="/patients" replace />
}
