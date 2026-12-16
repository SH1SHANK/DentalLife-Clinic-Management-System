import { StartupBrand } from "@/shared/ui/brand"
import { welcomeUnseen } from "@/shared/ui/brand/playback"
import { lazy, Suspense, useEffect } from "react"
import { MotionConfig } from "motion/react"
import { RouterProvider } from "react-router/dom"
import { AuthProvider, AuthTelemetryBridge, useAuth } from "@/features/auth"
import { ErrorBoundary } from "./ErrorBoundary"
import { router } from "./router"
import { initPwa } from "@/shared/pwa/register"
import { initInstallCapture } from "@/shared/pwa/install"
import { useReducedMotionPreference } from "@/shared/lib/preferences"
import { UpdatePrompt } from "@/shared/pwa/UpdatePrompt"
import { QueryProvider } from "./QueryProvider"

const Toaster = lazy(() =>
  import("@/shared/ui/primitives/sonner").then(({ Toaster }) => ({ default: Toaster })),
)

function Launch() {
  const { state } = useAuth()
  // A landing visit may redirect after the existing asynchronous staff check.
  // Never run a second eligibility query or start a competing intro.
  const path = router.state.location.pathname
  const reserve =
    path === "/welcome" ||
    (welcomeUnseen() &&
      ["/login", "/today", "/patients", "/calendar", "/overview", "/invite/accept"].includes(path))
  return (
    <StartupBrand
      ready={state.status !== "initializing" || path === "/" || path === "/terms" || path === "/privacy"}
      reserveHero={reserve}
    />
  )
}

export function App() {
  const reduced = useReducedMotionPreference()
  useEffect(() => {
    initInstallCapture()
    initPwa()
  }, [])

  return (
    <MotionConfig reducedMotion={reduced ? "always" : "never"}>
      <ErrorBoundary>
        <AuthProvider>
          <AuthTelemetryBridge />
          <Launch />
          <QueryProvider>
            <RouterProvider router={router} />
            <Suspense fallback={null}>
              <Toaster />
            </Suspense>
            <UpdatePrompt />
          </QueryProvider>
        </AuthProvider>
      </ErrorBoundary>
    </MotionConfig>
  )
}
