import { lazy, Suspense, useEffect } from "react"
import { MotionConfig } from "motion/react"
import { RouterProvider } from "react-router/dom"
import { AuthProvider } from "@/features/auth"
import { ErrorBoundary } from "./ErrorBoundary"
import { reportUnhandledError } from "@/shared/lib/analytics"
import { router } from "./router"
import { initPwa } from "@/shared/pwa/register"
import { initInstallCapture } from "@/shared/pwa/install"
import { useWorkspacePreferences } from "@/shared/lib/preferences"
import { UpdatePrompt } from "@/shared/pwa/UpdatePrompt"
import { QueryProvider } from "./QueryProvider"

const Toaster = lazy(() =>
  import("@/shared/ui/primitives/sonner").then(({ Toaster }) => ({ default: Toaster }))
)

export function App() {
  const prefs = useWorkspacePreferences()
  useEffect(() => {
    initInstallCapture()
    initPwa()
  }, [])

  return (
    <MotionConfig reducedMotion={prefs.motion === "reduced" ? "always" : prefs.motion === "full" ? "never" : "user"}>
      <ErrorBoundary>
        <AuthProvider>
          <QueryProvider>
            <RouterProvider router={router} onError={reportUnhandledError} />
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
